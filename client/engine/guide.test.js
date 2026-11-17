import { describe, expect, test } from 'bun:test';

import { seeded } from './dice';
import {
	GUIDE_STEPS,
	SONG_TYPES,
	guidedSong,
	hasNotes,
	homeSpan,
	partTrack,
	readyStep,
	rollPart,
	spreadPart,
} from './guide';
import { sectionSpans } from './song';

const step = id => GUIDE_STEPS.find(each => each.id === id);

describe('guided songs', () => {
	test('a song type sets the mood, marks the sections and gives each part an empty track', () => {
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
		expect(song.tracks.every(track => !track.clips.length)).toBe(true);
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

	test('a rolled part fits its home and stays in the song key', () => {
		const song = guidedSong('spooky');
		const bars = homeSpan(song, step('verse')).end - homeSpan(song, step('verse')).start;
		const notes = rollPart(song, step('verse'), seeded(3));
		expect(notes.length).toBeGreaterThan(0);
		expect(notes.every(note => note.step + note.length <= bars * 16)).toBe(true);
		expect(rollPart(song, step('drums'), seeded(3)).every(note => note.pitch < 8)).toBe(true);
	});

	test('moving on copies the part to every section it plays in, trimmed to fit', () => {
		const song = guidedSong('dance');
		const { clip } = readyStep(song, step('chords'));
		clip.notes = rollPart(song, step('chords'), seeded(9));
		expect(hasNotes(song, step('chords'))).toBe(true);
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
});
