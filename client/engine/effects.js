import { NOTE_NAMES } from './music';

export const NO_EFFECTS = { drive: 0, bass: 0, mid: 0, treble: 0, chorus: 0 };

export const AMP_PRESETS = {
	clean: { label: 'Clean', ...NO_EFFECTS },
	crunch: { label: 'Crunch', drive: 0.3, bass: 0.1, mid: 0.2, treble: 0.1, chorus: 0 },
	rock: { label: 'Rock', drive: 0.6, bass: 0.3, mid: -0.2, treble: 0.3, chorus: 0 },
	fuzz: { label: 'Fuzz', drive: 1, bass: 0.4, mid: 0.3, treble: -0.2, chorus: 0 },
	dreamy: { label: 'Dreamy', drive: 0, bass: 0, mid: -0.1, treble: 0.2, chorus: 0.7 },
	megaphone: { label: 'Megaphone', drive: 0.45, bass: -1, mid: 1, treble: -0.6, chorus: 0 },
};

export const effectsOf = track => ({ ...NO_EFFECTS, ...track.fx });

/** How hard the signal hits the clipper: unity at no drive, much hotter at full */
export const driveGain = drive => 1 + drive * 40;

/** Loudness put back after clipping, so turning up drive changes the sound more than the volume */
export const makeupGain = drive => 1 / (1 + drive * 1.5);

let softClip;

/** A soft clipper shared by every strip: round at the top like an amp, never harsh */
export const clipCurve = () => {
	if (!softClip) {
		softClip = new Float32Array(2049);
		for (let index = 0; index < softClip.length; index++)
			softClip[index] = Math.tanh((index / 1024 - 1) * 3) / Math.tanh(3);
	}
	return softClip;
};

/** The strongest repeating period in a block of sound, as a frequency, or null when nothing is clearly pitched */
export const detectPitch = (raw, sampleRate) => {
	let mean = 0;
	for (const sample of raw) mean += sample;
	mean /= raw.length;
	const data = raw.map(sample => sample - mean);
	let power = 0;
	for (const sample of data) power += sample * sample;
	if (Math.sqrt(power / data.length) < 0.01) return null;

	const minLag = Math.floor(sampleRate / 1400);
	const maxLag = Math.min(Math.floor(sampleRate / 50), data.length >> 1);
	const correlation = new Float32Array(maxLag + 1);
	for (let lag = minLag; lag <= maxLag; lag++) {
		let sum = 0;
		for (let index = 0; index + lag < data.length; index++) sum += data[index] * data[index + lag];
		// Per sample overlapped, so a long period, summed over fewer samples, isn't outweighed by the short lags
		correlation[lag] = sum / (data.length - lag);
	}

	let best = -1;
	let bestValue = 0;
	const threshold = Math.max(...correlation) * 0.9;
	for (let lag = minLag + 1; lag < maxLag; lag++) {
		if (
			correlation[lag] > threshold &&
			correlation[lag] >= correlation[lag - 1] &&
			correlation[lag] >= correlation[lag + 1]
		) {
			best = lag;
			bestValue = correlation[lag];
			break;
		}
	}
	if (best < 0 || bestValue <= 0) return null;

	const before = correlation[best - 1];
	const after = correlation[best + 1];
	const shift = (after - before) / (2 * (2 * bestValue - before - after) || 1);
	return sampleRate / (best + shift);
};

/** The nearest note to a frequency and how far off it is, in cents */
export const nearestNote = frequency => {
	const exact = 69 + 12 * Math.log2(frequency / 440);
	const pitch = Math.round(exact);
	return {
		name: NOTE_NAMES[((pitch % 12) + 12) % 12],
		octave: Math.floor(pitch / 12) - 1,
		cents: Math.round((exact - pitch) * 100),
	};
};

export const TUNINGS = {
	guitar: { label: 'Guitar', strings: [40, 45, 50, 55, 59, 64] },
	bass: { label: 'Bass', strings: [28, 33, 38, 43] },
	ukulele: { label: 'Ukulele', strings: [67, 60, 64, 69] },
	violin: { label: 'Violin', strings: [55, 62, 69, 76] },
	any: { label: 'Any note', strings: [] },
};

/** The string a note is closest to, and how far off it is in cents: sharp is positive */
export const nearestString = (frequency, strings) => {
	if (!strings.length) return null;
	const sung = 69 + 12 * Math.log2(frequency / 440);
	const string = strings.reduce((best, pitch) => (Math.abs(pitch - sung) < Math.abs(best - sung) ? pitch : best));
	return { string, cents: Math.round((sung - string) * 100) };
};
