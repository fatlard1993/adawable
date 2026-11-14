export const STEPS_PER_BAR = 16;

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const SCALES = {
	major: { label: 'Happy (major)', steps: [0, 2, 4, 5, 7, 9, 11] },
	minor: { label: 'Moody (minor)', steps: [0, 2, 3, 5, 7, 8, 10] },
	pentatonic: { label: "Can't miss (pentatonic)", steps: [0, 2, 4, 7, 9] },
	blues: { label: 'Bluesy', steps: [0, 3, 5, 6, 7, 10] },
	chromatic: { label: 'Every note', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
};

const LOWEST_PITCH = 36;
const HIGHEST_PITCH = 84;

export const noteName = pitch => `${NOTE_NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;

export const isBlackKey = pitch => NOTE_NAMES[pitch % 12].includes('#');

export const frequency = pitch => 440 * 2 ** ((pitch - 69) / 12);

export const inScale = (pitch, key, scale) => SCALES[scale].steps.includes((((pitch - key) % 12) + 12) % 12);

/** Pitches from high to low, the order a piano roll draws its rows */
export const scalePitches = (key, scale, low = LOWEST_PITCH, high = HIGHEST_PITCH) => {
	const pitches = [];
	for (let pitch = high; pitch >= low; pitch--) if (inScale(pitch, key, scale)) pitches.push(pitch);
	return pitches;
};

export const stepSeconds = bpm => 60 / bpm / 4;

export const barSeconds = bpm => stepSeconds(bpm) * STEPS_PER_BAR;
