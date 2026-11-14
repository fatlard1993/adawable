import { describe, expect, test } from 'bun:test';

import {
	addSection,
	applyRolledSong,
	createClip,
	createSong,
	createTrack,
	sectionAt,
	sectionColor,
	sectionSpans,
} from './song';
import { seeded } from './dice';

describe('sections', () => {
	const songWith = sections => ({
		...createSong(),
		bars: 16,
		tracks: [createTrack({ clips: [createClip({ start: 0, length: 12 })] })],
		sections,
	});

	test('each runs to the next, the last to the end of the song', () => {
		const song = songWith([
			{ id: 'b', start: 4, name: 'Chorus' },
			{ id: 'a', start: 0, name: 'Verse' },
		]);
		expect(sectionSpans(song).map(({ name, start, end }) => [name, start, end])).toEqual([
			['Verse', 0, 4],
			['Chorus', 4, 16],
		]);
		expect(sectionAt(song, 5).name).toBe('Chorus');
		expect(sectionAt(songWith([{ id: 'a', start: 2, name: 'Verse' }]), 1)).toBeUndefined();
	});

	test('a new section at a taken bar replaces it', () => {
		const song = songWith([{ id: 'a', start: 4, name: 'Verse' }]);
		addSection(song, 4, 'Bridge');
		expect(song.sections.map(({ name }) => name)).toEqual(['Bridge']);
		expect(song.sections[0].color).toBe(sectionColor('bridge'));
	});

	test('rolled songs come labeled', () => {
		const song = applyRolledSong(createSong(), seeded(5));
		expect(song.sections.map(({ name, start }) => [name, start])).toEqual([
			['Intro', 0],
			['Verse', 2],
			['Chorus', 6],
			['Verse', 10],
			['Chorus', 14],
			['Outro', 18],
		]);
	});
});
