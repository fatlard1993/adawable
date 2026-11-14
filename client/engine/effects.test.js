import { describe, expect, test } from 'bun:test';

import { FakeAudioContext } from '../testing/fakeAudio';
import {
	AMP_PRESETS,
	TUNINGS,
	clipCurve,
	detectPitch,
	driveGain,
	effectsOf,
	makeupGain,
	nearestNote,
	nearestString,
} from './effects';
import Graph from './Graph';
import { createSong, createTrack } from './song';

const sine = (frequency, sampleRate = 44100, length = 4096) =>
	Float32Array.from({ length }, (_, index) => 0.5 * Math.sin((2 * Math.PI * frequency * index) / sampleRate));

describe('effects', () => {
	test('a track with no effects is clean', () => {
		expect(effectsOf(createTrack())).toEqual({ drive: 0, bass: 0, mid: 0, treble: 0, chorus: 0 });
		expect(driveGain(0)).toBe(1);
		expect(makeupGain(0)).toBe(1);
	});

	test('the clipper is round and symmetric, and never goes past full', () => {
		const curve = clipCurve();
		expect(curve[1024]).toBeCloseTo(0);
		expect(curve[0]).toBeCloseTo(-1);
		expect(curve[2048]).toBeCloseTo(1);
		expect(curve[1536]).toBeCloseTo(-curve[512]);
	});

	test('every preset is a full set of settings', () => {
		for (const preset of Object.values(AMP_PRESETS))
			expect(Object.keys(preset).sort()).toEqual(['bass', 'chorus', 'drive', 'label', 'mid', 'treble']);
	});

	test('the mixer sets each strip from its track', () => {
		const graph = new Graph(new FakeAudioContext());
		const track = createTrack({ fx: { ...AMP_PRESETS.rock } });
		graph.sync({ ...createSong(), tracks: [track] });
		expect(graph.strip(track.id).clipper.curve).toBe(clipCurve());
		track.fx = { drive: 0 };
		graph.sync({ ...createSong(), tracks: [track] });
		expect(graph.strip(track.id).clipper.curve).toBeNull();
	});
});

describe('tuner', () => {
	test('hears an A', () => {
		const frequency = detectPitch(sine(440), 44100);
		expect(frequency).toBeCloseTo(440, 0);
		expect(nearestNote(frequency)).toMatchObject({ name: 'A', octave: 4 });
		expect(Math.abs(nearestNote(frequency).cents)).toBeLessThanOrEqual(2);
	});

	test('hears a low E string, and how far off it is', () => {
		const frequency = detectPitch(sine(84.2), 44100);
		const note = nearestNote(frequency);
		expect(note).toMatchObject({ name: 'E', octave: 2 });
		expect(note.cents).toBeGreaterThan(20);
	});

	test('silence has no pitch', () => {
		expect(detectPitch(new Float32Array(4096), 44100)).toBeNull();
	});
});

describe('tuning strings', () => {
	test('finds the guitar string being tuned and how far off it is', () => {
		const flatA = 110 * 2 ** (-20 / 1200);
		expect(nearestString(flatA, TUNINGS.guitar.strings)).toEqual({ string: 45, cents: -20 });
		expect(nearestString(330, TUNINGS.guitar.strings).string).toBe(64);
		expect(nearestString(440, TUNINGS.any.strings)).toBeNull();
	});
});
