/** MIDI clock runs at 24 pulses a beat; a step is a sixteenth, so 6 pulses a step */
export const CLOCKS_PER_STEP = 6;

export const DRUM_CHANNEL = 10;

/** The note each kit voice goes out as, by voice: the Circuit's own drum where it has one, General MIDI otherwise */
export const DRUM_NOTES = [60, 62, 39, 64, 65, 45, 50, 56];

const GM_DRUMS = {
	35: 0,
	36: 0,
	38: 1,
	40: 1,
	37: 1,
	39: 2,
	42: 3,
	44: 3,
	46: 4,
	41: 5,
	43: 5,
	45: 5,
	47: 6,
	48: 6,
	50: 6,
	56: 7,
};
const CIRCUIT_DRUMS = { 60: 0, 62: 1, 64: 3, 65: 4 };

/** Which drum a note plays, from a Circuit, a General MIDI kit, or anything else */
export const noteToVoice = note => CIRCUIT_DRUMS[note] ?? GM_DRUMS[note] ?? note % 8;

export const parseMessage = ([status, data1 = 0, data2 = 0]) => {
	const type = status & 0xf0;
	const channel = (status & 0x0f) + 1;
	if (type === 0x90 && data2 > 0) return { type: 'noteon', channel, note: data1, velocity: data2 / 127 };
	if (type === 0x80 || type === 0x90) return { type: 'noteoff', channel, note: data1 };
	if (type === 0xb0) return { type: 'cc', channel, control: data1, value: data2 / 127 };
	return { type: 'other', status };
};

export const noteOn = (channel, note, velocity) => [
	0x90 | (channel - 1),
	note,
	Math.max(1, Math.min(127, Math.round(velocity * 127))),
];

export const noteOff = (channel, note) => [0x80 | (channel - 1), note, 0];

export const allNotesOff = channel => [0xb0 | (channel - 1), 123, 0];

/** Song position in MIDI beats, which are sixteenths: one per step */
export const songPosition = step => [0xf2, step & 0x7f, (step >> 7) & 0x7f];

export const CLOCK = [0xf8];
export const START = [0xfa];
export const CONTINUE = [0xfb];
export const STOP = [0xfc];
