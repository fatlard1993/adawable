import { SCALES } from './music';

const PIANO_KEYS = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k', 'o', 'l', 'p', ';'];
const HOME_ROW = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';'];
const TOP_ROW = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'];

/**
 * The pitch a computer key plays. Drums: the home row is the kit. Every note: a piano along the home row with the
 * sharps above. Any other scale: the home row climbs the scale and the top row carries on an octave up, so no key
 * plays a wrong note.
 */
export const keyToPitch = (key, { kind, scale, root, octave }) => {
	const lower = key.toLowerCase();

	if (kind === 'drums') {
		const voice = HOME_ROW.indexOf(lower);
		return voice >= 0 && voice < 8 ? voice : null;
	}

	const base = 12 * (octave + 1) + root;

	if (scale === 'chromatic') {
		const semitone = PIANO_KEYS.indexOf(lower);
		return semitone >= 0 ? base + semitone : null;
	}

	const { steps } = SCALES[scale];
	let degree = HOME_ROW.indexOf(lower);
	if (degree < 0) {
		const top = TOP_ROW.indexOf(lower);
		if (top < 0) return null;
		degree = top + steps.length;
	}

	return base + 12 * Math.floor(degree / steps.length) + steps[degree % steps.length];
};
