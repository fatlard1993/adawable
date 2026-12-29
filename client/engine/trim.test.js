import { describe, expect, test } from 'bun:test';

import { audioWindow, fadePoints } from './fades';
import { createClip, createTrack, splitClip, trimStart } from './song';

describe('trimming', () => {
	test('the start never passes the end', () => {
		expect(trimStart(createClip({ start: 0, length: 2 }), 2, 2)).toBe(false);
	});

	test('a split at the edge of a clip makes nothing', () => {
		const clip = createClip({ start: 1, length: 3 });
		expect(splitClip(createTrack({ clips: [clip] }), clip, 1, 2)).toBeNull();
	});
});

describe('fades', () => {
	test('rises, holds, and falls', () => {
		expect(fadePoints({ offset: 0, remaining: 10, fadeIn: 1, fadeOut: 2 })).toEqual([
			{ at: 0, value: 0 },
			{ at: 1, value: 1 },
			{ at: 8, value: 1 },
			{ at: 10, value: 0 },
		]);
	});

	test('starting partway through a fade picks it up there', () => {
		expect(fadePoints({ offset: 0.5, remaining: 9.5, fadeIn: 1 })).toEqual([
			{ at: 0, value: 0.5 },
			{ at: 0.5, value: 1 },
			{ at: 9.5, value: 1 },
		]);
	});

	test('no fades is full volume', () => {
		expect(fadePoints({ offset: 0, remaining: 4 })).toEqual([
			{ at: 0, value: 1 },
			{ at: 4, value: 1 },
		]);
	});
});

describe('audio window', () => {
	test('plays only the cut, from where playback joins it', () => {
		expect(audioWindow({ offset: 0, clipSeconds: 8, cutIn: 1.25, cutOut: 6 })).toMatchObject({
			delay: 1.25,
			into: 1.25,
			duration: 4.75,
		});
		expect(audioWindow({ offset: 3, clipSeconds: 8, cutIn: 1.25, cutOut: 6 })).toMatchObject({
			delay: 0,
			into: 3,
			duration: 3,
		});
		expect(audioWindow({ offset: 7, clipSeconds: 8, cutOut: 6 })).toBeNull();
		expect(audioWindow({ offset: 0, clipSeconds: 8 })).toMatchObject({ delay: 0, into: 0, duration: 8 });
	});

	test('fades are measured from the cut', () => {
		const { points } = audioWindow({ offset: 0, clipSeconds: 8, cutIn: 2, fadeIn: 1 });
		expect(points.slice(0, 2)).toEqual([
			{ at: 0, value: 0 },
			{ at: 1, value: 1 },
		]);
	});
});
