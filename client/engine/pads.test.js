import { describe, expect, test } from 'bun:test';

import { FakeAudioContext } from '../testing/fakeAudio';
import { playNote, soundStart } from './instruments';
import { createTrack } from './song';
import { recordingIds, remapRecordings } from './songFile';

const recording = () => {
	const data = new Float32Array(8000);
	data.fill(0.5, 4000);
	return { duration: 1, sampleRate: 8000, length: 8000, numberOfChannels: 1, getChannelData: () => data };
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
