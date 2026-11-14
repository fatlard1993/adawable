import { LINES, automationAt } from './automation';
import { clipCurve, driveGain, effectsOf, makeupGain } from './effects';
import { SCALES, stepSeconds } from './music';
import { VOICES, processorSource } from './voice';

const impulse = (context, seconds = 2.4) => {
	const length = Math.floor(context.sampleRate * seconds);
	const buffer = context.createBuffer(2, length, context.sampleRate);
	for (let channel = 0; channel < 2; channel++) {
		const data = buffer.getChannelData(channel);
		for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
	}
	return buffer;
};

export const MASTER_LEVEL = 0.9;

/** Eases a control to a value; skipped when it's already headed there, so frequent syncs don't pile up automation */
const glide = (param, value, context, known) => {
	if (known && Math.abs((known.get(param) ?? Number.NaN) - value) < 1e-4) return;
	const fresh = known && !known.has(param);
	known?.set(param, value);
	if (fresh) param.setValueAtTime(value, context.currentTime);
	else param.setTargetAtTime(value, context.currentTime, 0.02);
};

/** The mixer: a strip per track (volume, pan, reverb and echo sends) into a shared master */
export default class Graph {
	strips = new Map();
	glided = new WeakMap();

	/** Forgets where controls were eased to, after playback moved them along their lines */
	forgetGlides() {
		this.glided = new WeakMap();
	}

	/** Drops every line's scheduled moves from now on, so a stopped song's controls don't keep travelling */
	cancelLines(time) {
		for (const strip of this.strips.values())
			for (const line of Object.values(LINES)) line.control(strip).cancelScheduledValues(time);
	}

	constructor(context) {
		this.context = context;

		this.master = context.createGain();
		this.master.gain.value = MASTER_LEVEL;
		this.limiter = context.createDynamicsCompressor();
		this.limiter.threshold.value = -10;
		this.limiter.ratio.value = 12;
		this.analyser = context.createAnalyser();
		this.analyser.fftSize = 512;
		this.master.connect(this.limiter).connect(this.analyser).connect(context.destination);

		this.reverb = context.createConvolver();
		this.reverb.buffer = impulse(context);
		this.reverb.connect(this.master);

		this.delay = context.createDelay(2);
		this.feedback = context.createGain();
		this.feedback.gain.value = 0.35;
		this.delay.connect(this.feedback).connect(this.delay);
		this.delay.connect(this.master);

		this.metronome = context.createGain();
		this.metronome.connect(context.destination);
	}

	strip(trackId) {
		return this.strips.get(trackId);
	}

	sync(song) {
		const { context } = this;
		this.delay.delayTime.value = stepSeconds(song.bpm) * 3;

		for (const [id, strip] of this.strips) {
			if (!song.tracks.some(track => track.id === id)) {
				strip.input.disconnect();
				strip.pan.disconnect();
				strip.chorusLfo?.stop();
				this.strips.delete(id);
			}
		}

		for (const track of song.tracks) {
			let strip = this.strips.get(track.id);
			if (!strip) {
				strip = {
					input: context.createGain(),
					volume: context.createGain(),
					pan: context.createStereoPanner(),
					reverb: context.createGain(),
					delay: context.createGain(),
					analyser: context.createAnalyser(),
					route: null,
				};
				strip.analyser.fftSize = 256;
				strip.volume.connect(strip.pan).connect(this.master);
				strip.pan.connect(strip.analyser);
				strip.pan.connect(strip.reverb).connect(this.reverb);
				strip.pan.connect(strip.delay).connect(this.delay);
				this.strips.set(track.id, strip);
			}
			for (const [key, line] of Object.entries(LINES)) {
				const points = track.automation?.[key];
				const at = points?.length ? automationAt(points, this.positionStep || 0) : line.resting(track);
				glide(line.control(strip), line.value(track, at), context, this.glided);
			}

			const fx = effectsOf(track);
			const plan = {
				voice: this.syncVoice(strip, track, song),
				drive: fx.drive > 0,
				tone: fx.bass !== 0 || fx.mid !== 0 || fx.treble !== 0,
				chorus: fx.chorus > 0,
			};
			this.route(strip, plan);

			if (plan.drive) {
				glide(strip.drive.gain, driveGain(fx.drive), context, this.glided);
				glide(strip.makeup.gain, makeupGain(fx.drive), context, this.glided);
			}
			if (plan.tone) {
				glide(strip.bass.gain, fx.bass * 12, context, this.glided);
				glide(strip.mid.gain, fx.mid * 12, context, this.glided);
				glide(strip.treble.gain, fx.treble * 12, context, this.glided);
			}
			if (plan.chorus) glide(strip.chorusWet.gain, fx.chorus * 0.8, context, this.glided);
		}
	}

	/**
	 * Wires a strip through only the effects it uses, so a track with its amp off costs a gain and a panner rather
	 * than a dozen nodes running for nothing. Rewired only when what's in use changes.
	 */
	route(strip, plan) {
		const signature = JSON.stringify(plan);
		if (strip.route === signature) return;
		strip.route = signature;

		for (const node of [strip.input, strip.voice, strip.makeup, strip.treble]) node?.disconnect();
		if (plan.drive && !strip.drive) this.buildDrive(strip);
		if (plan.tone && !strip.bass) this.buildTone(strip);
		if (plan.chorus && !strip.chorusDelay) this.buildChorus(strip);
		if (!plan.chorus && strip.chorusLfo) this.dropChorus(strip);

		let head = strip.input;
		if (plan.voice) head = head.connect(strip.voice);
		if (plan.drive) {
			head.connect(strip.drive);
			head = strip.makeup;
		}
		if (plan.tone) {
			head.connect(strip.bass);
			head = strip.treble;
		}
		head.connect(strip.volume);
		if (plan.chorus) head.connect(strip.chorusDelay);
		if (strip.clipper) strip.clipper.curve = plan.drive ? clipCurve() : null;
	}

	/** Loads the voice processor; until it's in, and where the browser has none, voices are natural */
	loadVoice() {
		if (!this.voiceLoading) {
			const worklet = this.context.audioWorklet;
			const url = worklet && URL.createObjectURL(new Blob([processorSource()], { type: 'application/javascript' }));
			this.voiceLoading = worklet
				? worklet.addModule(url).then(
						() => (this.voiceReady = true),
						error => (this.voiceError = error.message),
					)
				: Promise.resolve();
		}
		return this.voiceLoading;
	}

	/** Makes the voice processor the first time a track asks for a voice and keeps it told; answers whether it's in use */
	syncVoice(strip, track, song) {
		const mode = VOICES[track.voice] ? track.voice : 'off';
		if (mode === 'off' || !this.voiceReady) {
			if (strip.voice && strip.voiceSettings !== 'off') {
				strip.voiceSettings = 'off';
				strip.voice.port.postMessage({ mode: 'off' });
			}
			return false;
		}
		if (!strip.voice) {
			strip.voice = new AudioWorkletNode(this.context, 'adawable-voice', {
				numberOfInputs: 1,
				numberOfOutputs: 1,
				outputChannelCount: [1],
				channelCount: 1,
				channelCountMode: 'explicit',
			});
		}
		const settings = { mode, key: song.key, steps: SCALES[song.scale]?.steps, semitones: VOICES[mode].semitones || 0 };
		const told = JSON.stringify(settings);
		if (strip.voiceSettings !== told) {
			strip.voiceSettings = told;
			strip.voice.port.postMessage(settings);
		}
		return true;
	}

	buildDrive(strip) {
		const { context } = this;
		strip.drive = context.createGain();
		strip.clipper = context.createWaveShaper();
		strip.clipper.oversample = '2x';
		strip.makeup = context.createGain();
		strip.drive.connect(strip.clipper).connect(strip.makeup);
	}

	/** A three-band tone stack */
	buildTone(strip) {
		const { context } = this;
		const band = (type, frequency) => {
			const filter = context.createBiquadFilter();
			filter.type = type;
			filter.frequency.value = frequency;
			filter.gain.value = 0;
			return filter;
		};
		strip.bass = band('lowshelf', 200);
		strip.mid = band('peaking', 800);
		strip.treble = band('highshelf', 3200);
		strip.bass.connect(strip.mid).connect(strip.treble);
	}

	/** A chorus: a short delay swayed by a slow wobble, mixed in beside the dry sound */
	buildChorus(strip) {
		const { context } = this;
		strip.chorusDelay = context.createDelay(0.05);
		strip.chorusDelay.delayTime.value = 0.018;
		strip.chorusWet = context.createGain();
		strip.chorusWet.gain.value = 0;
		strip.chorusLfo = context.createOscillator();
		strip.chorusLfo.frequency.value = 0.9;
		const depth = context.createGain();
		depth.gain.value = 0.004;
		strip.chorusLfo.connect(depth).connect(strip.chorusDelay.delayTime);
		strip.chorusLfo.start();
		strip.chorusDelay.connect(strip.chorusWet).connect(strip.volume);
	}

	dropChorus(strip) {
		strip.chorusLfo.stop();
		strip.chorusWet.disconnect();
		strip.chorusDelay.disconnect();
		delete strip.chorusLfo;
		delete strip.chorusDelay;
		delete strip.chorusWet;
	}
}

/** How loud a node is right now, 0 to 1 */
const meterBuffers = new WeakMap();

export const level = analyser => {
	let data = meterBuffers.get(analyser);
	if (!data || data.length !== analyser.fftSize)
		meterBuffers.set(analyser, (data = new Float32Array(analyser.fftSize)));
	analyser.getFloatTimeDomainData(data);
	let peak = 0;
	for (const sample of data) peak = Math.max(peak, Math.abs(sample));
	return Math.min(1, peak);
};
