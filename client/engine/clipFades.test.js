import { describe, expect, test } from 'bun:test';

import { FakeAudioContext } from '../testing/fakeAudio';
import Engine from './Engine';
import { audioWindow, fadeAt } from './fades';
import { clearFades, createClip, createSong, createTrack, crossfade } from './song';

describe('clip fades', () => {
	test('a clip rises through its fade in and falls through its fade out', () => {
		expect(fadeAt(0, 4, 1, 2)).toBe(0);
		expect(fadeAt(0.5, 4, 1, 2)).toBe(0.5);
		expect(fadeAt(2, 4, 1, 2)).toBe(1);
		expect(fadeAt(3, 4, 1, 2)).toBe(0.5);
	});

	test('notes in a fading clip play softer', async () => {
		global.AudioContext = FakeAudioContext;
		const engine = new Engine();
		const clip = createClip({
			start: 0,
			length: 1,
			notes: [0, 4, 8, 12].map(step => ({ step, pitch: 60, length: 1, velocity: 1 })),
			fadeIn: 2.4 * 0.5,
		});
		const song = { ...createSong(), bpm: 100, tracks: [createTrack({ instrument: 'midi', clips: [clip] })] };
		engine.setSong(song);
		const sent = [];
		engine.midiOut = { send: message => sent.push(message) };
		await engine.play(0);
		for (let time = 0; time < 2.6; time += 0.05) {
			engine.context.currentTime = time;
			engine.tick();
		}
		engine.stop();
		const loudness = sent.filter(([status]) => status === 0x90).map(([, , velocity]) => velocity);
		expect(loudness.slice(0, 3)).toEqual([64, 127, 127]);
	});

	test('a crossfade lets a recording run past its end, fading, as the next fades in', () => {
		const first = createClip({ start: 0, length: 1, audio: { id: 'a', trim: 0 }, cutOut: 1 });
		const second = createClip({ start: 1, length: 1, audio: { id: 'b', trim: 0 } });
		const track = createTrack({ kind: 'audio', clips: [first, second] });
		expect(crossfade(track, first, 0.5)).toBe(true);
		expect(first).toMatchObject({ crossOut: 0.5, fadeOut: 0 });
		expect(first.cutOut).toBeUndefined();
		expect(second.fadeIn).toBe(0.5);
		const window = audioWindow({ offset: 0, clipSeconds: 2.4 + first.crossOut, fadeOut: first.crossOut });
		expect(window.duration).toBeCloseTo(2.9);
		expect(window.points.at(-1)).toEqual({ at: window.duration, value: 0 });
		expect(crossfade(track, second, 0.5)).toBe(false);
		clearFades(first);
		expect(first.crossOut).toBeUndefined();
	});

	test('note clips crossfade by fading out into the next fade in', () => {
		const first = createClip({ start: 0, length: 1 });
		const second = createClip({ start: 1, length: 2 });
		const track = createTrack({ clips: [first, second] });
		crossfade(track, first, 1);
		expect([first.fadeOut, second.fadeIn]).toEqual([1, 1]);
	});
});
