import { describe, expect, test } from 'bun:test';

import { FakeAudioContext } from '../testing/fakeAudio';
import { playNote, soundRoot, soundStart } from './instruments';
import { createTrack } from './song';
import { recordingIds, remapRecordings } from './songFile';

const recording = () => {
	const data = new Float32Array(8000);
	data.fill(0.5, 4000);
	return { duration: 1, sampleRate: 8000, length: 8000, numberOfChannels: 1, getChannelData: () => data };
};

const tone = (hertz, rate = 16000) => {
	const data = new Float32Array(rate);
	for (let index = 0; index < data.length; index++) data[index] = 0.5 * Math.sin((2 * Math.PI * hertz * index) / rate);
	return { duration: 1, sampleRate: rate, length: rate, numberOfChannels: 1, getChannelData: () => data };
};

describe('sound pads', () => {
	test('a pad starts where the sound does, past the quiet', () => {
		expect(soundStart(recording().getChannelData(0), 8000)).toBeCloseTo(0.495, 3);
		expect(soundStart(new Float32Array(10), 8000)).toBe(0);
	});

	test('a sound instrument plays its recording faster for higher notes', () => {
		const context = new FakeAudioContext();
		const sources = [];
		const make = context.createBufferSource.bind(context);
		context.createBufferSource = () => {
			const source = make();
			source.start = (time, offset) => (source.started = { time, offset });
			sources.push(source);
			return source;
		};
		const track = createTrack({ kind: 'synth', instrument: 'sound', sample: { audioId: 'goat', name: 'Goat' } });
		const buffers = new Map([['goat', recording()]]);
		playNote(context, context.destination, track, 72, 1, 0.8, buffers).stop(2);
		expect(sources[0].playbackRate.value).toBe(2);
		expect(sources[0].started.offset).toBeCloseTo(0.495, 3);
	});

	test('a sound played on keys is tuned to the note it rings at, within half an octave of C', () => {
		expect(soundRoot(tone(261.63).getChannelData(0), 16000)).toBeCloseTo(60, 1);
		expect(soundRoot(tone(440).getChannelData(0), 16000)).toBeCloseTo(57, 1);
		expect(soundRoot(tone(370).getChannelData(0), 16000)).toBeCloseTo(54, 1);
		expect(soundRoot(tone(392).getChannelData(0), 16000)).toBeCloseTo(55, 1);
		expect(soundRoot(recording().getChannelData(0), 8000)).toBe(60);
		let seed = 7;
		const noise = new Float32Array(16000).map(() => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
		expect(soundRoot(noise, 16000)).toBe(60);

		const context = new FakeAudioContext();
		const sources = [];
		const make = context.createBufferSource.bind(context);
		context.createBufferSource = () => {
			const source = make();
			source.start = () => {};
			sources.push(source);
			return source;
		};
		const track = createTrack({ kind: 'synth', instrument: 'sound', sample: { audioId: 'hum', name: 'Hum' } });
		const buffers = new Map([['hum', tone(440)]]);
		playNote(context, context.destination, track, 57, 0, 0.8, buffers);
		playNote(context, context.destination, track, 69, 0, 0.8, buffers);
		expect(sources[0].playbackRate.value).toBeCloseTo(1, 2);
		expect(sources[1].playbackRate.value).toBeCloseTo(2, 2);
	});

	test('a low bass is heard at its note, and a sound heard across octaves still plays on its note', () => {
		const rate = 44100;
		const saw = new Float32Array(rate).map((_, index) => {
			let value = 0;
			for (let harmonic = 1; harmonic <= 12; harmonic++)
				value += Math.sin((2 * Math.PI * 55 * harmonic * index) / rate) / harmonic;
			return 0.3 * value;
		});
		expect(soundRoot(saw, rate)).toBeCloseTo(57, 0);

		const split = new Float32Array(rate / 2).map((_, index) => {
			const octave = [0.138, 0.238].filter(boundary => index / rate >= boundary).length;
			const hertz = 220 * 2 ** octave;
			return 0.5 * Math.sin((2 * Math.PI * hertz * index) / rate);
		});
		expect(soundRoot(split, rate)).toBeCloseTo(57, 0);
	});

	test('a drum swaps in its pad, and the others stay built in', () => {
		const context = new FakeAudioContext();
		let sampled = 0;
		const make = context.createBufferSource.bind(context);
		context.createBufferSource = () => {
			const source = make();
			source.start = () => source.buffer?.sampleRate === 8000 && sampled++;
			return source;
		};
		const track = createTrack({ kind: 'drums', pads: { 1: { audioId: 'bark', name: 'Bark' } } });
		const buffers = new Map([['bark', recording()]]);
		playNote(context, context.destination, track, 1, 0, 0.8, buffers);
		playNote(context, context.destination, track, 0, 0, 0.8, buffers);
		expect(sampled).toBe(1);
	});

	test('song files carry pad and instrument sounds along', () => {
		const song = {
			tracks: [
				createTrack({ instrument: 'sound', sample: { audioId: 'goat' } }),
				createTrack({ kind: 'drums', pads: { 1: { audioId: 'bark' } } }),
			],
		};
		expect(recordingIds(song)).toEqual(['goat', 'bark']);
		remapRecordings(
			song,
			new Map([
				['goat', 'g2'],
				['bark', 'b2'],
			]),
		);
		expect(song.tracks[0].sample.audioId).toBe('g2');
		expect(song.tracks[1].pads[1].audioId).toBe('b2');
	});
});
