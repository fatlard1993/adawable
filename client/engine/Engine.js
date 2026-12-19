import { LINES, automationAt, drawnLines } from './automation';
import { audioWindow, fadeAt } from './fades';
import Graph, { MASTER_LEVEL } from './Graph';
import { songGain } from './songFade';
import { click, playNote } from './instruments';
import {
	CLOCK,
	CLOCKS_PER_STEP,
	CONTINUE,
	DRUM_CHANNEL,
	DRUM_NOTES,
	START,
	STOP,
	allNotesOff,
	noteOff,
	noteOn,
	songPosition,
} from './midi';
import { STEPS_PER_BAR, stepSeconds } from './music';
import { audioAt, looping, nextStep, notesAt } from './schedule';
import { audible, findTrack, songEnd } from './song';

/** How far ahead notes are handed to the audio thread: enough to ride out a busy moment on the page */
const LOOKAHEAD = 0.25;
const TICK_MS = 25;

/**
 * A metronome for the scheduler that keeps ticking when the tab is in the background, where the page's own timers
 * slow to once a second. Falls back to a page timer where workers aren't available.
 */
let tickerSource;

const ticker = callback => {
	if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL?.createObjectURL !== 'function') {
		const timer = setInterval(callback, TICK_MS);
		return () => clearInterval(timer);
	}
	tickerSource ??= URL.createObjectURL(
		new Blob([`setInterval(() => postMessage(0), ${TICK_MS});`], { type: 'application/javascript' }),
	);
	const worker = new Worker(tickerSource);
	worker.onmessage = callback;
	return () => worker.terminate();
};

export const midiChannel = track => track.midiChannel || (track.kind === 'drums' ? DRUM_CHANNEL : 1);

const midiNote = (track, pitch) => (track.kind === 'drums' ? DRUM_NOTES[pitch] : pitch);

/**
 * Plays a song live: a look-ahead scheduler over the mixer, notes played by hand, notes and clock sent to MIDI gear,
 * and the audio interface's inputs routed to the tracks that listen to them
 */
export default class Engine extends EventTarget {
	buffers = new Map();
	playing = false;
	position = 0;
	held = new Map();
	timeline = [];
	sources = new Set();
	taps = new Map();
	buses = new Map();
	midiOut = null;
	clock = false;
	recording = false;

	/**
	 * How much sound the audio thread keeps queued: little while recording or listening to a microphone, so what's
	 * heard stays close to what's sung and played; otherwise enough to ride out a busy computer without crackling
	 */
	get latencyHint() {
		const listening = this.song?.tracks.some(track => track.kind === 'audio' && (track.armed || track.monitor));
		return this.recording || listening ? 'balanced' : 'playback';
	}

	get context() {
		if (!this._context) {
			this.contextHint = this.latencyHint;
			this._context = new AudioContext({ latencyHint: this.contextHint });
			this.graph = new Graph(this._context);
			if (this.song) this.graph.sync(this.song);
			this.graph.loadVoice().then(() => this.song && this.graph.sync(this.song));
		}
		return this._context;
	}

	setSong(song) {
		this.song = song;
		this.graph?.sync(song);
		this.routeInputs();
	}

	setRecording(on) {
		this.recording = on;
		return this.fitLatency();
	}

	/**
	 * Swaps in a new audio context when the latency wanted changes, since a context's is fixed when it's made:
	 * playback carries on from where it was, on the same input and speakers
	 */
	fitLatency() {
		if (!this._context || this.contextHint === this.latencyHint) return;
		const old = this._context;
		const wasPlaying = this.playing;
		const step = this.currentStep();
		const stream = this.input?.source.mediaStream;
		this.stop({ restart: wasPlaying });
		for (const key of [...this.held.keys()]) this.release(key);
		this.setInput(null);
		this._context = null;
		this.graph = null;
		this.buses = new Map();
		old.close();
		if (old.sinkId) this.context.setSinkId?.(old.sinkId).catch(() => {});
		if (stream) this.setInput(stream);
		if (wasPlaying) return this.play(step);
	}

	async resume() {
		if (this.context.state !== 'running') await this.context.resume();
	}

	/** The bar after which playing stops: the last clip, or the loop's end when the loop reaches past it */
	get end() {
		const { loop } = this.song;
		return Math.max(1, songEnd(this.song), looping(loop) ? loop.end : 0);
	}

	close() {
		this.stop();
		this._context?.close();
	}

	/**
	 * Where this playback's notes go on a track: a bus of its own, so stopping can silence everything already
	 * handed to the audio thread at once. Notes played by hand skip it and are never cut off by a stop.
	 */
	busFor(key, destination) {
		let bus = this.buses.get(key);
		if (!bus) {
			bus = this.context.createGain();
			bus.connect(destination);
			this.buses.set(key, bus);
		}
		return bus;
	}

	silenceBuses() {
		const now = this.context.currentTime;
		for (const bus of this.buses.values()) {
			bus.gain.cancelScheduledValues(now);
			bus.gain.setTargetAtTime(0, now, 0.01);
			setTimeout(() => bus.disconnect(), 120);
		}
		this.buses = new Map();
	}

	/** An audio-clock time as a MIDI timestamp, lined up with when the audio is heard */
	midiTime(time) {
		const stamp = this.context.getOutputTimestamp?.();
		if (stamp?.performanceTime) return stamp.performanceTime + (time - stamp.contextTime) * 1000;
		return performance.now() + (time - this.context.currentTime) * 1000;
	}

	send(message, time) {
		try {
			this.midiOut?.send(message, time === undefined ? undefined : this.midiTime(time));
		} catch {
			this.midiOut = null;
		}
	}

	/** Plays from a step; a count-in clicks one bar first and the song starts after it */
	async play(fromStep = this.position, { countIn = false } = {}) {
		await this.resume();
		this.stop({ restart: true });
		this.playing = true;
		this.nextStep = fromStep >= this.end * STEPS_PER_BAR && !this.song.loop.on ? 0 : Math.floor(fromStep);
		this.position = this.nextStep;
		this.countInTime = this.context.currentTime + 0.06;
		this.nextTime = this.countInTime;
		if (countIn) {
			const beat = stepSeconds(this.song.bpm) * 4;
			const clicks = this.busFor('clicks', this.graph.metronome);
			for (let count = 0; count < 4; count++) click(this.context, clicks, this.countInTime + count * beat, count === 0);
			this.nextTime += beat * 4;
		}
		this.startTime = this.nextTime;
		const fade = songGain(this.nextStep, {
			fadeIn: this.song.fadeIn,
			fadeOut: this.song.fadeOut,
			endStep: songEnd(this.song) * STEPS_PER_BAR,
		});
		this.graph.master.gain.cancelScheduledValues(this.context.currentTime);
		this.graph.master.gain.setValueAtTime(MASTER_LEVEL * fade, this.startTime);
		this.jumped = true;
		this.pass = 0;
		this.timeline = [];
		if (this.clock) {
			this.send(songPosition(this.nextStep), this.startTime - 0.01);
			this.send(this.nextStep ? CONTINUE : START, this.startTime);
		}
		this.stopTicking = ticker(() => this.tick());
		this.tick();
		this.dispatchEvent(new Event('play'));
	}

	/** Stops playing and silences what was queued; a stop on the way to playing again says so as `restart` */
	stop({ restart = false } = {}) {
		if (!this.playing) return;
		this.playing = false;
		this.stopTicking?.();
		clearTimeout(this.ending);
		this.position = this.currentStep();
		this.graph.positionStep = this.position;
		this.graph.forgetGlides();
		this.graph.sync(this.song);
		for (const source of this.sources) source.stop();
		this.sources.clear();
		this.silenceBuses();
		this.graph.cancelLines(this.context.currentTime);
		this.timeline = [];
		this.graph.master.gain.cancelScheduledValues(this.context.currentTime);
		this.graph.master.gain.setTargetAtTime(MASTER_LEVEL, this.context.currentTime, 0.02);
		if (this.midiOut) {
			this.midiOut.clear?.();
			if (this.clock) this.send(STOP);
			const channels = new Set(this.song.tracks.filter(track => track.instrument === 'midi').map(midiChannel));
			channels.forEach(channel => this.send(allNotesOff(channel)));
		}
		this.dispatchEvent(new CustomEvent('stop', { detail: { restart } }));
	}

	seek(step) {
		const wasPlaying = this.playing;
		this.stop({ restart: wasPlaying });
		this.position = Math.max(0, step);
		if (this.graph) {
			this.graph.positionStep = this.position;
			this.graph.forgetGlides();
			this.graph.sync(this.song);
		}
		if (wasPlaying) this.play(this.position);
		else this.dispatchEvent(new Event('seek'));
	}

	tick() {
		const { song, context, end } = this;

		if (this.playing && this.nextTime < context.currentTime - 0.05) this.nextTime = context.currentTime + 0.02;
		while (this.playing && this.nextTime < context.currentTime + LOOKAHEAD) {
			const step = this.nextStep;
			const time = this.nextTime;
			const duration = stepSeconds(song.bpm);

			if (this.jumped && this.timeline.length) this.pass++;
			this.timeline.push({ step, time, pass: this.pass });
			this.graph.positionStep = step;
			if (this.timeline.length > 64) this.timeline.shift();

			try {
				this.schedule(context, this.graph, song, step, time, this.jumped);
			} catch (error) {
				this.dispatchEvent(new CustomEvent('trouble', { detail: error }));
			}
			if (song.metronome && step % 4 === 0)
				click(context, this.busFor('clicks', this.graph.metronome), time, step % STEPS_PER_BAR === 0);
			if (this.clock)
				for (let pulse = 0; pulse < CLOCKS_PER_STEP; pulse++)
					this.send(CLOCK, time + (pulse * duration) / CLOCKS_PER_STEP);

			const next = nextStep(this.ignoreLoop ? { ...song, loop: { ...song.loop, on: false } } : song, step, end);
			if (!next) {
				this.stopTicking?.();
				this.ending = setTimeout(
					() => {
						this.stop();
						this.seek(0);
						this.dispatchEvent(new Event('ended'));
					},
					(time + duration - context.currentTime) * 1000,
				);
				break;
			}
			this.nextStep = next.step;
			this.jumped = next.jumped;
			this.nextTime = time + duration;
		}
	}

	/** Everything that starts at one step: shared with the offline render, which has no MIDI */
	schedule(context, graph, song, step, time, jumpedIn) {
		const duration = stepSeconds(song.bpm);
		const live = context === this._context;
		const fade = songGain(step, { fadeIn: song.fadeIn, fadeOut: song.fadeOut, endStep: songEnd(song) * STEPS_PER_BAR });
		if (song.fadeIn || song.fadeOut) graph.master.gain.linearRampToValueAtTime(MASTER_LEVEL * fade, time);
		else if (jumpedIn) graph.master.gain.setValueAtTime(MASTER_LEVEL, time);

		for (const track of song.tracks) {
			const strip = graph.strip(track.id);
			if (!strip) continue;
			for (const [key, points] of drawnLines(track)) {
				const control = LINES[key].control(strip);
				const value = LINES[key].value(track, automationAt(points, step));
				if (jumpedIn) control.setValueAtTime(value, time);
				else control.linearRampToValueAtTime(value, time);
			}
		}

		for (const { track, note, clip } of notesAt(song, step)) {
			const clipSeconds = clip.length * STEPS_PER_BAR * duration;
			const velocity = (note.velocity ?? 0.85) * fadeAt(note.step * duration, clipSeconds, clip.fadeIn, clip.fadeOut);
			if (velocity <= 0.001) continue;
			if (track.instrument === 'midi') {
				if (!live) continue;
				const channel = midiChannel(track);
				const pitch = midiNote(track, note.pitch);
				this.send(noteOn(channel, pitch, velocity), time);
				this.send(noteOff(channel, pitch), time + note.length * duration - 0.005);
				continue;
			}
			const strip = graph.strip(track.id);
			if (!strip) continue;
			const destination = live ? this.busFor(track.id, strip.input) : strip.input;
			playNote(context, destination, track, note.pitch, time, velocity, this.buffers).stop(
				time + note.length * duration,
			);
		}

		for (const { track, clip, offsetSteps } of audioAt(song, step, jumpedIn)) {
			const buffer = this.buffers.get(clip.audio.id);
			const strip = graph.strip(track.id);
			if (!buffer || !strip) continue;
			const window = audioWindow({
				offset: offsetSteps * duration,
				clipSeconds: clip.length * STEPS_PER_BAR * duration + (clip.crossOut || 0),
				cutIn: clip.cutIn,
				cutOut: clip.crossOut ? undefined : clip.cutOut,
				fadeIn: clip.fadeIn,
				fadeOut: clip.crossOut || clip.fadeOut,
			});
			if (!window) continue;
			const offset = Math.max(0, (clip.audio.trim || 0) + window.into);
			if (offset >= buffer.duration) continue;
			const start = time + window.delay;
			const source = context.createBufferSource();
			source.buffer = buffer;
			const gain = context.createGain();
			window.points.forEach(({ at, value }, index) =>
				index ? gain.gain.linearRampToValueAtTime(value, start + at) : gain.gain.setValueAtTime(value, start + at),
			);
			source.connect(gain).connect(live ? this.busFor(track.id, strip.input) : strip.input);
			source.start(start, offset, window.duration);
			if (live) {
				this.sources.add(source);
				source.onended = () => this.sources.delete(source);
			}
		}
	}

	get countingIn() {
		return this.playing && (this._context?.currentTime ?? 0) < this.startTime;
	}

	/** The beat of the count-in being heard, 4 down to 1, or null once the song has started */
	countInBeat() {
		if (!this.playing || !this.countingIn) return null;
		const beat = stepSeconds(this.song.bpm) * 4;
		const elapsed = this._context.currentTime - this.countInTime;
		return elapsed < 0 ? null : 4 - Math.floor(elapsed / beat);
	}

	/** How many times the loop has come round since play began, as heard */
	currentPass() {
		const now = this._context?.currentTime ?? 0;
		let pass = 0;
		for (const entry of this.timeline) if (entry.time <= now) pass = entry.pass;
		return pass;
	}

	/** The step under the playhead now, from when the scheduled steps sound */
	currentStep() {
		if (!this.playing && !this.timeline.length) return this.position;
		const context = this._context;
		const now = (context?.currentTime ?? 0) - (context?.outputLatency || context?.baseLatency || 0);
		const stepTime = stepSeconds(this.song.bpm);
		let current = this.timeline[0];
		for (const entry of this.timeline) if (entry.time <= now) current = entry;
		if (!current) return this.position;
		return current.step + Math.max(0, Math.min(1, (now - current.time) / stepTime));
	}

	/** A note played by hand, held until release(key) */
	press(key, trackId, pitch, velocity = 0.85) {
		const track = findTrack(this.song, trackId);
		if (!track || track.kind === 'audio') return;
		this.release(key);

		if (track.instrument === 'midi') {
			const channel = midiChannel(track);
			const note = midiNote(track, pitch);
			this.send(noteOn(channel, note, velocity));
			this.held.set(key, { stop: () => this.send(noteOff(channel, note)) });
			return;
		}

		const strip = this.graph?.strip(trackId);
		if (!strip) return;
		this.held.set(
			key,
			playNote(this.context, strip.input, track, pitch, this.context.currentTime + 0.005, velocity, this.buffers),
		);
	}

	release(key) {
		this.held.get(key)?.stop(this.context.currentTime);
		this.held.delete(key);
	}

	/** A short taste of a note, for clicking it into a grid */
	preview(trackId, pitch) {
		const track = findTrack(this.song, trackId);
		if (!track || !audible(this.song, track)) return;
		this.resume();
		this.press('preview', trackId, pitch);
		setTimeout(() => this.release('preview'), 220);
	}

	async loadAudio(id, arrayBuffer) {
		if (this.buffers.has(id)) return this.buffers.get(id);
		const buffer = await this.context.decodeAudioData(arrayBuffer);
		this.buffers.set(id, buffer);
		return buffer;
	}

	/** Takes the audio interface's stream; each microphone track then listens to its own channel */
	setInput(stream) {
		this.input?.source.disconnect();
		this.taps.forEach(tap => tap.monitor.disconnect());
		this.taps.clear();
		this.input = null;
		if (!stream) return;

		const source = this.context.createMediaStreamSource(stream);
		const channels = stream.getAudioTracks()[0]?.getSettings().channelCount || source.channelCount || 1;
		const splitter = this.context.createChannelSplitter(channels);
		source.connect(splitter);
		this.input = { source, splitter, channels, analysers: [] };
		this.routeInputs();
	}

	/** A meter for each of the interface's channels */
	inputLevels() {
		if (!this.input) return [];
		const { splitter, channels, analysers } = this.input;
		while (analysers.length < channels) {
			const analyser = this.context.createAnalyser();
			analyser.fftSize = 512;
			splitter.connect(analyser, analysers.length);
			analysers.push(analyser);
		}
		return analysers;
	}

	routeInputs() {
		this.fitLatency();
		if (!this.input || !this.graph) return;
		const { splitter, channels } = this.input;
		const context = this.context;

		for (const [id, tap] of this.taps) {
			if (!findTrack(this.song, id)) {
				tap.monitor.disconnect();
				this.taps.delete(id);
			}
		}

		for (const track of this.song.tracks) {
			if (track.kind !== 'audio') continue;
			const channel = Math.min(track.input?.channel ?? 0, channels - 1);
			const stereo = Boolean(track.input?.stereo) && channels > 1;
			const key = `${channel}:${stereo}`;
			let tap = this.taps.get(track.id);

			if (tap?.key !== key) {
				tap?.monitor.disconnect();
				let node;
				if (stereo) {
					node = context.createChannelMerger(2);
					splitter.connect(node, channel, 0);
					splitter.connect(node, Math.min(channel + 1, channels - 1), 1);
				} else {
					node = context.createGain();
					splitter.connect(node, channel);
				}
				const monitor = context.createGain();
				node.connect(monitor);
				tap = { key, node, monitor, channels: stereo ? 2 : 1, strip: null };
				this.taps.set(track.id, tap);
			}

			const strip = this.graph.strip(track.id);
			if (tap.strip !== strip) {
				tap.monitor.disconnect();
				tap.monitor.connect(strip.input);
				tap.strip = strip;
			}
			tap.monitor.gain.setTargetAtTime(track.monitor ? 1 : 0, context.currentTime, 0.02);
		}
	}
}
