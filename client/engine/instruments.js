import { detectPitch } from './effects';
import { frequency } from './music';

export const DRUM_VOICES = ['Kick', 'Snare', 'Clap', 'Hi-hat', 'Open hat', 'Low tom', 'High tom', 'Cowbell'];

export const DRUM_KITS = {
	punchy: { label: 'Punchy', tune: 1, decay: 1, tone: 1 },
	tiny: { label: 'Tiny toy', tune: 1.8, decay: 0.45, tone: 1.6 },
	boom: { label: 'Big boom', tune: 0.75, decay: 1.8, tone: 0.7 },
};

export const SYNTHS = {
	keys: {
		label: 'Keys',
		waves: ['triangle', 'sine'],
		attack: 0.005,
		decay: 0.6,
		sustain: 0.25,
		release: 0.3,
		cutoff: 4000,
	},
	bass: {
		label: 'Bass',
		waves: ['sawtooth'],
		octave: -1,
		attack: 0.005,
		decay: 0.2,
		sustain: 0.6,
		release: 0.1,
		cutoff: 900,
		sweep: 1800,
		q: 6,
	},
	lead: {
		label: 'Lead',
		waves: ['square'],
		attack: 0.01,
		decay: 0.1,
		sustain: 0.7,
		release: 0.15,
		cutoff: 3000,
		vibrato: 5,
	},
	pad: {
		label: 'Dreamy pad',
		waves: ['sawtooth', 'sawtooth'],
		detune: 12,
		attack: 0.5,
		decay: 0.5,
		sustain: 0.8,
		release: 1.2,
		cutoff: 1600,
	},
	pluck: {
		label: 'Pluck',
		waves: ['sawtooth'],
		attack: 0.002,
		decay: 0.25,
		sustain: 0,
		release: 0.2,
		cutoff: 600,
		sweep: 5000,
		q: 3,
	},
	bell: { label: 'Bell', waves: ['sine'], fm: 3.5, attack: 0.002, decay: 1.2, sustain: 0, release: 0.8, cutoff: 8000 },
	chip: {
		label: 'Video game',
		waves: ['square'],
		attack: 0.001,
		decay: 0.05,
		sustain: 0.6,
		release: 0.05,
		cutoff: 12000,
	},
	organ: {
		label: 'Organ',
		waves: ['sine', 'sine', 'sine'],
		harmonics: [1, 2, 4],
		attack: 0.01,
		decay: 0.1,
		sustain: 0.9,
		release: 0.08,
		cutoff: 6000,
	},
	wobble: {
		label: 'Wobble bass',
		waves: ['sawtooth', 'square'],
		octave: -1,
		detune: 8,
		attack: 0.01,
		decay: 0.1,
		sustain: 0.9,
		release: 0.1,
		cutoff: 500,
		wobble: 4,
		q: 8,
	},
};

const noiseBuffers = new WeakMap();

const noise = context => {
	if (!noiseBuffers.has(context)) {
		const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
		noiseBuffers.set(context, buffer);
	}
	const source = context.createBufferSource();
	source.buffer = noiseBuffers.get(context);
	source.loop = true;
	return source;
};

const envelope = (context, destination, time, peak, decay) => {
	const gain = context.createGain();
	gain.gain.setValueAtTime(0.0001, time);
	gain.gain.exponentialRampToValueAtTime(peak, time + 0.002);
	gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);
	gain.connect(destination);
	return gain;
};

const tone = (context, destination, time, { type = 'sine', from, to, sweep = 0.05, peak, decay }) => {
	const osc = context.createOscillator();
	osc.type = type;
	osc.frequency.setValueAtTime(from, time);
	osc.frequency.exponentialRampToValueAtTime(to, time + sweep);
	osc.connect(envelope(context, destination, time, peak, decay));
	osc.start(time);
	osc.stop(time + decay + 0.05);
};

const hiss = (context, destination, time, { filter = 'highpass', frequency: cutoff, q = 1, peak, decay }) => {
	const source = noise(context);
	const biquad = context.createBiquadFilter();
	biquad.type = filter;
	biquad.frequency.value = cutoff;
	biquad.Q.value = q;
	source.connect(biquad).connect(envelope(context, destination, time, peak, decay));
	source.start(time);
	source.stop(time + decay + 0.05);
};

const drumVoices = [
	(c, d, t, k, v) =>
		tone(c, d, t, { from: 150 * k.tune, to: 45 * k.tune, sweep: 0.12, peak: v, decay: 0.45 * k.decay }),
	(c, d, t, k, v) => {
		tone(c, d, t, { type: 'triangle', from: 220 * k.tune, to: 160 * k.tune, peak: v * 0.5, decay: 0.12 * k.decay });
		hiss(c, d, t, { frequency: 1800 * k.tone, peak: v * 0.6, decay: 0.2 * k.decay });
	},
	(c, d, t, k, v) => {
		for (const offset of [0, 0.012, 0.024])
			hiss(c, d, t + offset, { filter: 'bandpass', frequency: 1200 * k.tone, q: 2, peak: v * 0.8, decay: 0.03 });
		hiss(c, d, t + 0.03, { filter: 'bandpass', frequency: 1200 * k.tone, q: 2, peak: v * 0.8, decay: 0.2 * k.decay });
	},
	(c, d, t, k, v) => hiss(c, d, t, { frequency: 7000 * k.tone, peak: v * 0.35, decay: 0.05 * k.decay }),
	(c, d, t, k, v) => hiss(c, d, t, { frequency: 6000 * k.tone, peak: v * 0.3, decay: 0.35 * k.decay }),
	(c, d, t, k, v) =>
		tone(c, d, t, { from: 140 * k.tune, to: 80 * k.tune, sweep: 0.2, peak: v * 0.8, decay: 0.4 * k.decay }),
	(c, d, t, k, v) =>
		tone(c, d, t, { from: 260 * k.tune, to: 160 * k.tune, sweep: 0.2, peak: v * 0.8, decay: 0.3 * k.decay }),
	(c, d, t, k, v) => {
		for (const pitch of [540, 800]) {
			tone(c, d, t, {
				type: 'square',
				from: pitch * k.tune,
				to: pitch * k.tune,
				peak: v * 0.15,
				decay: 0.25 * k.decay,
			});
		}
	},
];

const playDrum = (context, destination, kitId, voice, time, velocity) => {
	const kit = DRUM_KITS[kitId] || DRUM_KITS.punchy;
	drumVoices[voice]?.(context, destination, time, kit, velocity);
	return { stop() {} };
};

const playSynth = (context, destination, synthId, pitch, time, velocity) => {
	const synth = SYNTHS[synthId] || SYNTHS.keys;
	const hz = frequency(pitch + 12 * (synth.octave || 0));
	const amp = context.createGain();
	const filter = context.createBiquadFilter();
	const level = velocity * 0.32;
	const oscillators = [];

	filter.type = 'lowpass';
	filter.Q.value = synth.q || 0.7;
	filter.frequency.setValueAtTime(synth.cutoff + (synth.sweep || 0), time);
	if (synth.sweep) filter.frequency.exponentialRampToValueAtTime(synth.cutoff, time + synth.decay);

	amp.gain.setValueAtTime(0.0001, time);
	amp.gain.exponentialRampToValueAtTime(level, time + synth.attack);
	amp.gain.setTargetAtTime(Math.max(0.0001, level * synth.sustain), time + synth.attack, synth.decay / 3);

	synth.waves.forEach((type, i) => {
		const osc = context.createOscillator();
		osc.type = type;
		osc.frequency.value = hz * (synth.harmonics?.[i] || 1);
		if (synth.detune) osc.detune.value = i % 2 ? synth.detune : -synth.detune;
		const mix = context.createGain();
		mix.gain.value = 1 / synth.waves.length / (synth.harmonics ? i + 1 : 1);
		osc.connect(mix).connect(filter);
		oscillators.push(osc);
	});

	const modulate = (rate, depth, target) => {
		const lfo = context.createOscillator();
		const lfoGain = context.createGain();
		lfo.frequency.value = rate;
		lfoGain.gain.value = depth;
		lfo.connect(lfoGain).connect(target);
		oscillators.push(lfo);
	};

	if (synth.fm) {
		const mod = context.createOscillator();
		const modGain = context.createGain();
		mod.frequency.value = hz * synth.fm;
		modGain.gain.setValueAtTime(hz * 2, time);
		modGain.gain.exponentialRampToValueAtTime(1, time + synth.decay);
		mod.connect(modGain);
		oscillators.forEach(osc => modGain.connect(osc.frequency));
		oscillators.push(mod);
	}
	if (synth.vibrato) oscillators.slice().forEach(osc => modulate(synth.vibrato, 4, osc.detune));
	if (synth.wobble) modulate(synth.wobble, synth.cutoff * 0.8, filter.frequency);

	filter.connect(amp).connect(destination);
	oscillators.forEach(osc => osc.start(time));

	let stopped = false;
	return {
		stop(at = context.currentTime) {
			if (stopped) return;
			stopped = true;
			const end = Math.max(at, time + synth.attack);
			amp.gain.cancelScheduledValues(end);
			amp.gain.setTargetAtTime(0.0001, end, synth.release / 3);
			oscillators.forEach(osc => osc.stop(end + synth.release * 2 + 0.05));
		},
	};
};

const SAMPLE_ROOT = 60;

const starts = new WeakMap();

/** Where a recording's sound actually begins, past the quiet before it, so a pad hits on the beat */
export const soundStart = (data, sampleRate, threshold = 0.04) => {
	for (let index = 0; index < data.length; index++)
		if (Math.abs(data[index]) > threshold) return Math.max(0, index / sampleRate - 0.005);
	return 0;
};

const startOf = buffer => {
	if (!starts.has(buffer)) starts.set(buffer, soundStart(buffer.getChannelData(0), buffer.sampleRate));
	return starts.get(buffer);
};

const PITCH_WINDOW = 2048;
const roots = new WeakMap();

const fold = note => SAMPLE_ROOT + ((((note - SAMPLE_ROOT) % 12) + 18) % 12) - 6;
const apart = (a, b) => Math.min(Math.abs(a - b), 12 - Math.abs(a - b));

/**
 * The note a sound rings at, folded to within half an octave of C before the windows are compared, so a window that
 * hears the octave above still agrees and the sound plays near its own speed; C for a sound with no steady pitch.
 */
export const soundRoot = (data, sampleRate, from = 0) => {
	const notes = [];
	for (let window = 0; window < 6; window++) {
		const at = Math.floor((from + 0.04 + window * 0.05) * sampleRate);
		if (at + PITCH_WINDOW > data.length) break;
		const heard = detectPitch(data.subarray(at, at + PITCH_WINDOW), sampleRate);
		if (heard) notes.push(fold(69 + 12 * Math.log2(heard / 440)));
	}
	const agreeing = notes
		.map(note => notes.filter(other => apart(note, other) < 0.5))
		.reduce((most, group) => (group.length > most.length ? group : most), []);
	return agreeing.length >= 3 ? agreeing[0] : SAMPLE_ROOT;
};

const rootOf = buffer => {
	if (!roots.has(buffer)) roots.set(buffer, soundRoot(buffer.getChannelData(0), buffer.sampleRate, startOf(buffer)));
	return roots.get(buffer);
};

/** A recording played as an instrument: faster for higher notes, slower for lower ones, its own pitch on its note */
const playSample = (context, destination, buffer, semitones, time, velocity) => {
	const source = context.createBufferSource();
	source.buffer = buffer;
	source.playbackRate.value = 2 ** (semitones / 12);
	const gain = context.createGain();
	gain.gain.setValueAtTime(velocity, time);
	source.connect(gain).connect(destination);
	source.start(time, startOf(buffer));
	let stopped = false;
	return {
		stop(at = context.currentTime) {
			if (stopped) return;
			stopped = true;
			gain.gain.setTargetAtTime(0, at, 0.03);
			source.stop(at + 0.2);
		},
	};
};

/** Starts one note on a track's instrument; the handle stops it, for a held note. `buffers` holds the sounds pads play */
export const playNote = (context, destination, track, pitch, time, velocity = 0.8, buffers = new Map()) => {
	if (track.kind === 'drums') {
		const pad = buffers.get(track.pads?.[pitch]?.audioId);
		if (pad) {
			playSample(context, destination, pad, 0, time, velocity);
			return { stop() {} };
		}
		return playDrum(context, destination, track.instrument, pitch, time, velocity);
	}
	if (track.instrument === 'sound') {
		const sample = buffers.get(track.sample?.audioId);
		return sample ? playSample(context, destination, sample, pitch - rootOf(sample), time, velocity) : { stop() {} };
	}
	return playSynth(context, destination, track.instrument, pitch, time, velocity);
};

export const click = (context, destination, time, accent) =>
	tone(context, destination, time, {
		type: 'square',
		from: accent ? 1600 : 1000,
		to: accent ? 1600 : 1000,
		peak: 0.2,
		decay: 0.04,
	});
