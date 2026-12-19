import { Notify } from '@vanilla-bean/components';
import { uploadAudio } from '../api';
import { writePoint } from '../engine/automation';
import Capture from '../engine/capture';
import { STEPS_PER_BAR } from '../engine/music';
import { looping } from '../engine/schedule';
import { clipAt, createClip, createTrack, findTrack, fits } from '../engine/song';
import { lastFullTake, loopTakes } from '../engine/takes';
import { encodeWav } from '../engine/wav';

const clipsOutside = (clips, start, length) =>
	clips.filter(clip => clip.start + clip.length <= start || clip.start >= start + length);

/** Recording: takes from the interface, notes played live, control moves written into lines */
export default {
	/** Starts or stops recording. `replace` makes a take over the armed tracks' old takes rather than beside them */
	async toggleRecord({ replace = false } = {}) {
		if (this.recording) {
			this.engine.stop();
			return;
		}

		const selected = findTrack(this.song, this.selection.trackId);
		let armed = this.song.tracks.filter(track => track.kind === 'audio' && track.armed);
		if (!armed.length && selected?.kind === 'audio') {
			selected.armed = true;
			this.autoArmed = selected.id;
			armed = [selected];
		}
		if (!armed.length && !selected) {
			new Notify({ intent: 'warning', content: 'Pick a track to record onto first' });
			return;
		}

		await this.engine.setRecording(true);
		let captures = [];
		if (armed.length) {
			try {
				await this.openInput();
				captures = await Promise.all(
					armed.map(async track => {
						const tap = this.engine.taps.get(track.id);
						return { trackId: track.id, capture: await Capture.create(this.engine.context, tap.node, tap.channels) };
					}),
				);
			} catch (error) {
				this.engine.setRecording(false);
				new Notify({ intent: 'danger', content: `Couldn't start recording: ${error.message}` });
				return;
			}
		}

		if (selected && selected.kind !== 'audio') this.checkpoint();
		const now = this.engine.currentStep();
		const { loop } = this.song;
		let startStep = captures.length ? Math.floor(now / STEPS_PER_BAR) * STEPS_PER_BAR : now;
		if (captures.length && looping(loop)) startStep = loop.start * STEPS_PER_BAR;
		this.recording = true;
		captures.forEach(({ capture }) => capture.start());
		if (captures.length || !this.engine.playing)
			await this.engine.play(startStep, { countIn: Boolean(this.song.countIn) });
		this.take = {
			captures,
			startStep,
			songAt: this.engine.startTime,
			loop: looping(loop) ? { ...loop } : null,
			mode: this.song.loopRecord || 'stack',
			replace,
			clearedPass: null,
		};
		this.transport.sync();
	},

	async onStop() {
		this.lineWrites = null;
		const take = this.take;
		const { context } = this.engine;
		const heard = (context.outputLatency || 0) + (context.baseLatency || 0);
		const recordings = (take?.captures || []).map(({ trackId, capture }) => {
			const result = capture.stop();
			capture.disconnect();
			return result && { trackId, ...result };
		});
		this.recording = false;
		this.take = null;
		this.engine.setRecording(false);
		if (this.autoArmed) {
			const track = findTrack(this.song, this.autoArmed);
			if (track) track.armed = false;
			this.autoArmed = null;
			this.engine.routeInputs();
			this.arrangement.renderHeaders();
		}
		this.transport.sync();
		for (const key of this.heldNotes.keys()) this.endNote(key);
		if (!recordings.length) return;

		const empty = recordings.filter(each => !each).length;
		if (empty)
			this.complain(
				`Nothing came in on ${empty === 1 ? 'one of the armed tracks' : `${empty} armed tracks`}: check which input it listens to.`,
				'warning',
			);

		await this.saveTakes(recordings.filter(Boolean), {
			start: take.startStep / STEPS_PER_BAR,
			songAt: take.songAt,
			latency: heard + this.gear.inputLatency + this.gear.settings.offsetMs / 1000,
			loop: take.loop,
			mode: take.mode,
			replace: take.replace,
		});
	},

	/**
	 * Stores each recording and puts it in the song. One that fails to upload stays in this page's memory, offered
	 * again from the warning, until the page closes.
	 */
	async saveTakes(recordings, where) {
		const placed = [];
		const failed = [];
		for (const recording of recordings) {
			let id = recording.id;
			try {
				id ??= await uploadAudio(encodeWav(recording.buffer));
			} catch {
				failed.push(recording);
				continue;
			}
			this.engine.buffers.set(id, recording.buffer);
			placed.push({ trackId: recording.trackId, ...this.placeRecording(id, recording, where) });
		}

		if (placed.length) {
			this.change(
				song => {
					for (const { trackId, audio, passes, length } of placed) {
						const original = findTrack(song, trackId);
						if (original && where.replace) original.clips = clipsOutside(original.clips, where.start, length);
						let track = original;
						if (!track || !fits(track, where.start, length)) {
							const count = song.tracks.filter(({ kind }) => kind === 'audio').length;
							track = createTrack({
								kind: 'audio',
								name: `Take ${count + 1}`,
								color: original?.color,
								input: original?.input,
							});
							song.tracks.splice(original ? song.tracks.indexOf(original) + 1 : song.tracks.length, 0, track);
						}
						if (where.loop && where.mode === 'replace') {
							track.clips = clipsOutside(track.clips, where.start, length);
						}
						const clip = createClip({ start: where.start, length, audio, ...(passes && { takes: passes }) });
						track.clips.push(clip);
						this.selection = { trackId: track.id, clipId: clip.id };
					}
				},
				{ structure: true },
			);
		}

		if (failed.length) {
			new Notify({
				intent: 'danger',
				content:
					failed.length === 1
						? "A take couldn't be saved to the computer yet. It's kept on this page until you try again."
						: `${failed.length} takes couldn't be saved to the computer yet. They're kept on this page until you try again.`,
				actions: [{ textContent: 'Try again', onPointerPress: () => this.saveTakes(failed, where) }],
			});
		}
		return placed.length;
	},

	/** Where a recording sits in the song: lined up with the beat, split into takes when it went round a loop */
	placeRecording(id, { buffer, startTime }, { songAt, latency, loop, mode }) {
		const trim = Math.max(0, songAt - startTime + latency);
		if (!loop)
			return { audio: { id, trim }, length: Math.max(1, Math.ceil((buffer.duration - trim) / this.barSeconds)) };
		const loopBars = loop.end - loop.start;
		const all = loopTakes({ id, trim, duration: buffer.duration, loopSeconds: loopBars * this.barSeconds });
		const chosen = all[lastFullTake(all)];
		const passes =
			mode === 'stack' && all.length > 1 ? all.map(({ trim: offset }) => ({ id, trim: offset })) : undefined;
		return { audio: { id, trim: chosen.trim }, length: loopBars, passes };
	},

	/** Re-recording over a loop: the first note of each pass clears what the loop held on this track */
	clearLoopForPass(track) {
		const take = this.take;
		const { loop } = this.song;
		if (!take || take.mode !== 'replace' || !looping(loop)) return;
		const pass = this.engine.currentPass();
		if (take.clearedPass === pass) return;
		take.clearedPass = pass;
		const from = loop.start * STEPS_PER_BAR;
		const to = loop.end * STEPS_PER_BAR;
		for (const clip of track.clips) {
			const offset = clip.start * STEPS_PER_BAR;
			clip.notes = clip.notes.filter(note => note.step + offset < from || note.step + offset >= to);
		}
	},

	recordNote(track, pitch, velocity) {
		this.clearLoopForPass(track);
		const at = Math.round(this.engine.currentStep());
		const { loop } = this.song;
		const step = loop.on && at === loop.end * STEPS_PER_BAR ? loop.start * STEPS_PER_BAR : at;
		const bar = Math.floor(step / STEPS_PER_BAR);
		let clip = clipAt(track, bar);
		if (!clip) {
			if (!fits(track, bar, 1)) return null;
			clip = createClip({ start: bar, length: 1 });
			track.clips.push(clip);
		}
		const local = step - clip.start * STEPS_PER_BAR;
		if (clip.notes.some(note => note.step === local && note.pitch === pitch)) return null;
		const note = { step: local, pitch, length: 1, velocity };
		clip.notes.push(note);
		this.selection = { trackId: track.id, clipId: clip.id };
		this.changed();
		return { note, clip, startedAt: step };
	},

	startNote(key, track, pitch, velocity = 0.85) {
		this.engine.press(key, track.id, pitch, velocity);
		const recorded =
			this.recording && this.engine.playing && !this.engine.countingIn ? this.recordNote(track, pitch, velocity) : null;
		this.heldNotes.set(key, recorded);
	},

	endNote(key) {
		this.engine.release(key);
		const recorded = this.heldNotes.get(key);
		this.heldNotes.delete(key);
		if (!recorded) return;
		const held = Math.round(this.engine.currentStep()) - recorded.startedAt;
		const room = recorded.clip.length * STEPS_PER_BAR - recorded.note.step;
		recorded.note.length = Math.max(1, Math.min(room, held));
		this.changed();
	},

	/**
	 * A control moved while recording: written into the track's line for it at the step playing now, and the line
	 * shown so you can watch it being drawn. Answers false when not recording, for the control to set itself.
	 */
	writeLine(track, key, value) {
		if (!this.recording || !this.engine.playing || this.engine.countingIn) return false;
		const target = findTrack(this.song, track.id);
		if (!target) return false;
		this.lineWrites ??= new Map();
		if (!this.lineWrites.size) this.checkpoint();
		const id = `${target.id}:${key}`;
		const step = Math.round(this.engine.currentStep());
		target.automation = {
			...target.automation,
			[key]: writePoint(target.automation?.[key], { step, value, since: this.lineWrites.get(id) }),
		};
		this.lineWrites.set(id, step);
		if (this.arrangement.automating.get(target.id) !== key) this.arrangement.automating.set(target.id, key);
		this.changed();
		return true;
	},

	/** Karaoke records a voice: when no microphone track is armed, it makes one to sing onto */
	readySinging() {
		if (this.song.tracks.some(track => track.kind === 'audio' && track.armed)) return;
		const track = createTrack({
			kind: 'audio',
			part: 'singing',
			name: '🎤 Singing',
			input: { channel: 0, stereo: false },
			armed: true,
		});
		this.change(song => song.tracks.push(track), { structure: true });
	},
};
