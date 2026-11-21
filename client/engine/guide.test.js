import { describe, expect, test } from 'bun:test';

import { seeded } from './dice';
import {
	GUIDE_STEPS,
	SONG_TYPES,
	dropEmptyPart,
	guidedSong,
	homeClip,
	homeSpan,
	madeStep,
	padPitches,
	partTrack,
	readyStep,
	rollPart,
	spreadPart,
	stepReady,
} from './guide';
import { DRUM_KITS, SYNTHS } from './instruments';
import { SCALES, inScale } from './music';
import { sectionSpans } from './song';

const step = id => GUIDE_STEPS.find(each => each.id === id);

describe('guided songs', () => {
	test('every kind of song plays real instruments in a real scale, and has words to make sounds from', () => {
		for (const [id, type] of Object.entries(SONG_TYPES)) {
			const { drums, ...synths } = type.sounds;
			expect([id, drums in DRUM_KITS]).toEqual([id, true]);
			for (const synth of Object.values(synths)) expect([id, synth in SYNTHS]).toEqual([id, true]);
			expect([id, type.scale in SCALES]).toEqual([id, true]);
			expect([id, Boolean(type.kitIdea && type.soundIdea)]).toEqual([id, true]);
		}
	});

	test('a song type sets the mood, marks the sections and is ready to make the beat', () => {
		const song = guidedSong('lullaby');
		expect(song).toMatchObject({
			bpm: SONG_TYPES.lullaby.bpm,
			scale: 'pentatonic',
			guide: { type: 'lullaby', step: 0 },
		});
		expect(sectionSpans(song).map(({ name }) => name)).toEqual([
			'Intro',
			'Verse',
			'Chorus',
			'Verse',
			'Chorus',
			'Outro',
		]);
		expect(song.tracks.map(({ part }) => part)).toEqual(['drums', 'bass', 'chords', 'melody']);
		expect(partTrack(song, 'melody').instrument).toBe('bell');
		expect(stepReady(song, step('drums'))).toBe(true);
		expect(song.loop).toEqual({ on: true, start: 2, end: 6 });
		expect(guidedSong('nonsense').guide.type).toBe('dance');
	});

	test('readying a step loops its home section and leaves one clip there to fill', () => {
		const song = guidedSong('rock');
		const { track, clip } = readyStep(song, step('chorus'));
		expect(song.loop).toEqual({ on: true, start: 6, end: 10 });
		expect(track.part).toBe('melody');
		expect(clip).toMatchObject({ start: 6, length: 4, notes: [] });
		expect(readyStep(song, step('chorus')).clip).toBe(clip);
		expect(track.clips).toHaveLength(1);
	});

	test('a part dragged off its bar is still the part, never replaced', () => {
		const song = guidedSong('dance');
		const { clip } = readyStep(song, step('drums'));
		clip.notes = rollPart(song, step('drums'), seeded(4));
		clip.start = 3;
		expect(readyStep(song, step('drums')).clip).toBe(clip);
		expect(madeStep(song, step('drums'))).toBe(true);
		spreadPart(song, step('drums'));
		const starts = partTrack(song, 'drums')
			.clips.map(each => each.start)
			.toSorted((a, b) => a - b);
		expect(starts).toEqual([3, 7, 11, 15]);
	});

	test('a rolled part fits its home and stays in the song key', () => {
		const song = guidedSong('spooky');
		const span = homeSpan(song, step('verse'));
		const notes = rollPart(song, step('verse'), seeded(3));
		expect(notes.length).toBeGreaterThan(0);
		expect(notes.every(note => note.step + note.length <= (span.end - span.start) * 16)).toBe(true);
		expect(rollPart(song, step('drums'), seeded(3)).every(note => note.pitch < 8)).toBe(true);
	});

	test('moving on copies the part to every section it plays in, trimmed to fit', () => {
		const song = guidedSong('dance');
		const { clip } = readyStep(song, step('chords'));
		clip.notes = rollPart(song, step('chords'), seeded(9));
		expect(spreadPart(song, step('chords'))).toBe(true);
		const clips = partTrack(song, 'chords').clips.toSorted((a, b) => a.start - b.start);
		expect(clips.map(({ start, length }) => [start, length])).toEqual([
			[0, 2],
			[2, 4],
			[6, 4],
			[10, 4],
			[14, 4],
			[18, 2],
		]);
		expect(clips[0].notes.every(note => note.step + note.length <= 32)).toBe(true);
		spreadPart(song, step('chords'));
		expect(partTrack(song, 'chords').clips).toHaveLength(6);
	});

	test('a skipped part copies nothing and leaves no silent clip behind', () => {
		const song = guidedSong('dance');
		readyStep(song, step('bass'));
		expect(spreadPart(song, step('bass'))).toBe(false);
		dropEmptyPart(song, step('bass'));
		expect(partTrack(song, 'bass').clips).toHaveLength(0);
		expect(homeClip(song, step('bass'))).toBeNull();
	});

	test('the verse tune and the chorus tune share a track without covering each other', () => {
		const song = guidedSong('silly');
		readyStep(song, step('verse')).clip.notes = rollPart(song, step('verse'), seeded(1));
		spreadPart(song, step('verse'));
		readyStep(song, step('chorus')).clip.notes = rollPart(song, step('chorus'), seeded(2));
		spreadPart(song, step('chorus'));
		const starts = partTrack(song, 'melody')
			.clips.map(({ start }) => start)
			.toSorted((a, b) => a - b);
		expect(starts).toEqual([2, 6, 10, 14]);
	});

	test('a step whose section was renamed has nowhere to be made', () => {
		const song = guidedSong('rock');
		song.sections.forEach(section => section.name === 'Verse' && (section.name = 'Story'));
		expect(homeSpan(song, step('bass'))).toBeNull();
		expect(readyStep(song, step('bass'))).toEqual({});
	});

	test('pads play the drum kit, or eight notes of the scale where the part sits', () => {
		const song = guidedSong('spooky');
		expect(padPitches(song, 'drums')).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
		const bass = padPitches(song, 'bass');
		expect(bass).toHaveLength(8);
		expect(bass.every(pitch => inScale(pitch, song.key, song.scale))).toBe(true);
		expect(bass[0]).toBeLessThan(padPitches(song, 'melody')[0]);
		expect(bass).toEqual(bass.toSorted((a, b) => a - b));
	});
});
