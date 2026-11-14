import { describe, expect, test } from 'bun:test';

import { roleOf, rollDrums, rollMelody, rollSong, seeded } from './dice';
import { inScale } from './music';
import { createClip, createTrack } from './song';

const inside = (notes, bars) =>
	notes.every(({ step, length }) => step >= 0 && length >= 1 && step + length <= bars * 16);

describe('beat dice', () => {
	test('the same seed rolls the same part', () => {
		expect(rollDrums(2, seeded(7))).toEqual(rollDrums(2, seeded(7)));
		expect(rollDrums(2, seeded(7))).not.toEqual(rollDrums(2, seeded(8)));
	});

	test('drums: a kick on every one, a backbeat, all inside the clip', () => {
		for (let seed = 1; seed < 30; seed++) {
			const notes = rollDrums(2, seeded(seed));
			expect(inside(notes, 2)).toBe(true);
			expect(notes.some(({ step, pitch }) => step === 0 && pitch === 0)).toBe(true);
			expect(notes.some(({ step, pitch }) => step === 4 && (pitch === 1 || pitch === 2))).toBe(true);
			expect(notes.every(({ pitch }) => pitch >= 0 && pitch < 8)).toBe(true);
		}
	});

	test('every synth part stays in key and inside the clip', () => {
		for (const role of ['melody', 'bass', 'chords']) {
			for (let seed = 1; seed < 30; seed++) {
				const notes = rollMelody({ bars: 2, key: 2, scale: 'minor', role, random: seeded(seed) });
				expect(notes.length).toBeGreaterThan(0);
				expect(inside(notes, 2)).toBe(true);
				expect(notes.every(({ pitch }) => inScale(pitch, 2, 'minor'))).toBe(true);
			}
		}
	});

	test('bass sits low, chords stack three notes', () => {
		const bass = rollMelody({ bars: 1, role: 'bass', random: seeded(3) });
		expect(Math.max(...bass.map(({ pitch }) => pitch))).toBeLessThanOrEqual(52);
		const chords = rollMelody({ bars: 1, role: 'chords', random: seeded(3) });
		expect(chords.filter(({ step }) => step === 0)).toHaveLength(3);
	});

	test('the instrument decides the part', () => {
		expect(roleOf('bass')).toBe('bass');
		expect(roleOf('pad')).toBe('chords');
		expect(roleOf('lead')).toBe('melody');
	});
});

describe('rolling a whole song', () => {
	const song = rollSong({ key: 0, scale: 'major', random: seeded(11), createTrack, createClip });

	test('drums, bass, chords and a melody across every section', () => {
		expect(song.tracks.map(({ name }) => name)).toEqual(['Drums', 'Bass', 'Chords', 'Melody']);
		expect(song.bars).toBe(20);
		expect(song.bpm).toBeGreaterThanOrEqual(85);
		expect(song.bpm).toBeLessThanOrEqual(125);
		const chords = song.tracks[2];
		expect(chords.clips.map(({ start }) => start)).toEqual([0, 2, 6, 10, 14, 18]);
	});

	test('a chorus sounds the same each time it comes back, as its own copy', () => {
		const melody = song.tracks[3];
		const [, firstChorus, , secondChorus] = melody.clips;
		expect(firstChorus.start).toBe(6);
		expect(secondChorus.notes).toEqual(firstChorus.notes);
		expect(secondChorus.notes).not.toBe(firstChorus.notes);
		expect(melody.clips[0].notes).not.toEqual(firstChorus.notes);
	});

	test('no clips overlap on any track', () => {
		for (const track of song.tracks) {
			const clips = [...track.clips].sort((a, b) => a.start - b.start);
			clips.forEach(
				(clip, index) =>
					index && expect(clip.start).toBeGreaterThanOrEqual(clips[index - 1].start + clips[index - 1].length),
			);
		}
	});
});
