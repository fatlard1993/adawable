import { describe, expect, test } from 'bun:test';

import { songEnd } from '../client/engine/song';

import { demoSong } from './demoSong';

describe('demo song', () => {
	test('comes ready to show off: parts, sections, lyrics inside the song, and a cover', () => {
		const { name, song } = demoSong();
		expect(name).toBe('Dino Stomp');
		expect(song.tracks.map(({ name: track }) => track)).toEqual(['Drums', 'Bass', 'Chords', 'Melody']);
		expect(song.sections.map(({ name: section }) => section)).toEqual([
			'Intro',
			'Verse',
			'Chorus',
			'Verse',
			'Chorus',
			'Outro',
		]);
		expect(song.lyrics.every(({ step }) => step < songEnd(song) * 16)).toBe(true);
		expect(song.cover.stickers.length).toBeGreaterThan(0);
	});

	test('is the same every time, so screenshots match', () => {
		const strip = ({ song }) => song.tracks.map(({ color, clips }) => [color, clips.map(({ notes }) => notes)]);
		expect(strip(demoSong())).toEqual(strip(demoSong()));
	});
});
