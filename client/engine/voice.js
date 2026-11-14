import { detectPitch } from './effects';

export const VOICES = {
	off: { label: 'Natural' },
	tune: { label: 'Auto-tune' },
	chipmunk: { label: 'Chipmunk', semitones: 9 },
	monster: { label: 'Monster', semitones: -7 },
	robot: { label: 'Robot' },
};

/**
 * A real-time pitch shifter: two read heads sweep a short delay line at the shifted speed, each faded in and out
 * so their wrap-arounds don't click. Plain enough to run inside an AudioWorklet.
 */
export class PitchShifter {
	constructor(size = 2048) {
		this.size = size;
		this.buffer = new Float32Array(size * 2);
		this.write = 0;
		this.delay = 0;
	}

	process(input, output, ratio) {
		const { buffer, size } = this;
		const length = buffer.length;
		for (let index = 0; index < input.length; index++) {
			buffer[this.write] = input[index];
			this.delay = (this.delay + 1 - ratio + size) % size;
			let sum = 0;
			for (let head = 0; head < 2; head++) {
				const delay = (this.delay + head * (size / 2)) % size;
				const position = (this.write - delay + length) % length;
				const whole = Math.floor(position);
				const part = position - whole;
				const sample = buffer[whole] * (1 - part) + buffer[(whole + 1) % length] * part;
				sum += sample * Math.sin((Math.PI * delay) / size);
			}
			output[index] = sum * 0.75;
			this.write = (this.write + 1) % length;
		}
	}
}

/**
 * How much to shift a sung frequency: to the nearest note of the scale for auto-tune, to the key's root for the
 * robot, or by a fixed interval
 */
export const voiceRatio = ({ mode, frequency, key = 0, steps = [0, 2, 4, 5, 7, 9, 11], semitones = 0 }) => {
	if (mode === 'chipmunk' || mode === 'monster') return 2 ** (semitones / 12);
	if (!frequency) return 1;
	const sung = 69 + 12 * Math.log2(frequency / 440);
	let target;
	if (mode === 'robot') {
		target = Math.round((sung - key) / 12) * 12 + key;
	} else {
		let best = Infinity;
		for (let octave = Math.floor(sung / 12) - 1; octave <= Math.floor(sung / 12) + 1; octave++) {
			for (const step of steps) {
				const pitch = octave * 12 + key + step;
				if (Math.abs(pitch - sung) < Math.abs(best - sung)) best = pitch;
			}
		}
		target = best;
	}
	return 2 ** ((target - sung) / 12);
};

/** The worklet's source, built from the same tested functions the rest of the app uses */
export const processorSource = () => `
const detectPitch = ${detectPitch.toString()};
const voiceRatio = ${voiceRatio.toString()};
const PitchShifter = ${PitchShifter.toString()};

class Voice extends AudioWorkletProcessor {
	constructor() {
		super();
		this.shifter = new PitchShifter(2048);
		this.settings = { mode: 'off' };
		this.history = new Float32Array(2048);
		this.decimated = new Float32Array(1024);
		this.filled = 0;
		this.ratio = 1;
		this.target = 1;
		this.port.onmessage = ({ data }) => (this.settings = data);
	}

	listen(input) {
		this.history.copyWithin(0, input.length);
		this.history.set(input, this.history.length - input.length);
		this.filled += input.length;
		if (this.filled < 512) return;
		this.filled = 0;
		for (let index = 0; index < this.decimated.length; index++) this.decimated[index] = this.history[index * 2];
		const frequency = detectPitch(this.decimated, sampleRate / 2);
		this.target = voiceRatio({ ...this.settings, frequency });
	}

	process([input], [output]) {
		const source = input[0];
		const destination = output[0];
		if (!source || !destination) return true;
		if (this.settings.mode === 'off') {
			destination.set(source);
			return true;
		}
		this.listen(source);
		const glide = this.settings.mode === 'tune' || this.settings.mode === 'robot' ? 0.5 : 1;
		this.ratio += (this.target - this.ratio) * glide;
		this.shifter.process(source, destination, this.ratio);
		for (let channel = 1; channel < output.length; channel++) output[channel].set(destination);
		return true;
	}
}
registerProcessor('adawable-voice', Voice);
`;
