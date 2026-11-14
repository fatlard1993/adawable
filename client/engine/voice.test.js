import { describe, expect, test } from 'bun:test';

import { detectPitch } from './effects';
import { PitchShifter, processorSource, voiceRatio } from './voice';

const sine = (frequency, length, sampleRate = 44100) =>
	Float32Array.from({ length }, (_, index) => 0.5 * Math.sin((2 * Math.PI * frequency * index) / sampleRate));

describe('voice', () => {
	test('the shifter moves a tone up an octave', () => {
		const shifter = new PitchShifter(2048);
		const input = sine(220, 44100 / 2);
		const output = new Float32Array(input.length);
		shifter.process(input, output, 2);
		expect(detectPitch(output.slice(-4096), 44100)).toBeCloseTo(440, -1);
	});

	test('auto-tune pulls a sharp A down to the scale', () => {
		const ratio = voiceRatio({ mode: 'tune', frequency: 452, key: 0, steps: [0, 2, 4, 5, 7, 9, 11] });
		expect(452 * ratio).toBeCloseTo(440, 1);
	});

	test('auto-tune skips notes outside the scale', () => {
		const fSharp = 440 * 2 ** (-3 / 12);
		const ratio = voiceRatio({ mode: 'tune', frequency: fSharp * 1.01, key: 0, steps: [0, 2, 4, 7, 9] });
		const tuned = 69 + 12 * Math.log2((fSharp * 1.01 * ratio) / 440);
		expect([64, 67]).toContain(Math.round(tuned));
	});

	test('the robot sings everything on the root', () => {
		const ratio = voiceRatio({ mode: 'robot', frequency: 330, key: 0 });
		expect(69 + 12 * Math.log2((330 * ratio) / 440)).toBeCloseTo(60, 5);
	});

	test('chipmunk and monster are fixed shifts; nothing sung means no shift', () => {
		expect(voiceRatio({ mode: 'chipmunk', semitones: 12 })).toBe(2);
		expect(voiceRatio({ mode: 'tune', frequency: null })).toBe(1);
	});

	test('the worklet source parses', () => {
		expect(
			() => new Function('AudioWorkletProcessor', 'registerProcessor', 'sampleRate', processorSource()),
		).not.toThrow();
	});

	test('the worklet auto-tunes a sharp note as it plays', () => {
		let Voice;
		class AudioWorkletProcessor {
			port = {};
		}
		new Function('AudioWorkletProcessor', 'registerProcessor', 'sampleRate', processorSource())(
			AudioWorkletProcessor,
			(name, processor) => (Voice = processor),
			44100,
		);
		const voice = new Voice();
		voice.port.onmessage({ data: { mode: 'tune', key: 0, steps: [0, 2, 4, 5, 7, 9, 11] } });
		const input = sine(452, 44100);
		const output = new Float32Array(input.length);
		for (let offset = 0; offset < input.length; offset += 128) {
			const block = output.subarray(offset, offset + 128);
			voice.process([[input.subarray(offset, offset + 128)]], [[block]]);
		}
		expect(detectPitch(output.slice(-4096), 44100)).toBeCloseTo(440, -1);
	});
});
