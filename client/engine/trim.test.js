import { describe, expect, test } from 'bun:test';

import { audioWindow, fadePoints } from './fades';
import { createClip, createTrack, earliestStart, splitClip, trimStart } from './song';

describe('trimming', () => {
	test('trimming the start keeps notes where they were in the song', () => {
		const clip = createClip({
			start: 0,
			length: 2,
			notes: [
				{ step: 4, pitch: 60, length: 2 },
				{ step: 20, pitch: 62, length: 1 },
				{ step: 14, pitch: 64, length: 4 },
			],
		});
		expect(trimStart(clip, 1, 2)).toBe(true);
		expect(clip).toMatchObject({ start: 1, length: 1 });
		expect(clip.notes).toEqual([
			{ step: 4, pitch: 62, length: 1 },
			{ step: 0, pitch: 64, length: 2 },
		]);
	});

	test('a recording moves further in when trimmed, and can be pulled back only as far as it has sound', () => {
		const clip = createClip({
			start: 2,
			length: 2,
			audio: { id: 'a', trim: 2.5 },
			takes: [
				{ id: 'a', trim: 2.5 },
				{ id: 'a', trim: 10.5 },
			],
		});
		expect(earliestStart(clip, 2)).toBe(1);
		expect(trimStart(clip, 0, 2)).toBe(false);
		expect(trimStart(clip, 3, 2)).toBe(true);
		expect(clip.audio.trim).toBe(4.5);
		expect(clip.takes.map(({ trim }) => trim)).toEqual([4.5, 12.5]);
		expect(trimStart(clip, 2, 2)).toBe(true);
		expect(clip.audio.trim).toBe(2.5);
	});

	test('the start never passes the end', () => {
		expect(trimStart(createClip({ start: 0, length: 2 }), 2, 2)).toBe(false);
	});

	test('splitting makes two clips that play the same as one', () => {
		const clip = createClip({
			start: 1,
			length: 3,
			notes: [
				{ step: 2, pitch: 60, length: 1 },
				{ step: 30, pitch: 62, length: 4 },
			],
			fadeIn: 0.5,
			fadeOut: 1,
		});
		const track = createTrack({ clips: [clip] });
		const second = splitClip(track, clip, 2, 2);
		expect(track.clips).toHaveLength(2);
		expect(clip).toMatchObject({ start: 1, length: 1, fadeIn: 0.5, fadeOut: 0 });
		expect(clip.notes).toEqual([{ step: 2, pitch: 60, length: 1 }]);
		expect(second).toMatchObject({ start: 2, length: 2, fadeIn: 0, fadeOut: 1 });
		expect(second.notes).toEqual([{ step: 14, pitch: 62, length: 4 }]);
		expect(splitClip(track, clip, 1, 2)).toBeNull();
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
