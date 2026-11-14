import { describe, expect, test } from 'bun:test';

import { deleteSection, duplicateSection, moveSection } from './arrange';
import { createClip, createSong, createTrack } from './song';

const BAR = 2;

/** Verse at 0-2, chorus at 2-4, outro at 4-5; one long clip crosses verse into chorus */
const build = () => {
	const drums = createTrack({
		kind: 'drums',
		clips: [
			createClip({
				start: 0,
				length: 3,
				notes: [
					{ step: 0, pitch: 0, length: 1 },
					{ step: 36, pitch: 1, length: 1 },
				],
			}),
		],
	});
	const keys = createTrack({
		clips: [
			createClip({ start: 2, length: 2, notes: [{ step: 0, pitch: 60, length: 4 }] }),
			createClip({ start: 4, length: 1, notes: [] }),
		],
	});
	return {
		...createSong(),
		tracks: [drums, keys],
		sections: [
			{ id: 'v', start: 0, name: 'Verse' },
			{ id: 'c', start: 2, name: 'Chorus' },
			{ id: 'o', start: 4, name: 'Outro' },
		],
		lyrics: [
			{ text: 'verse line', step: 0 },
			{ text: 'chorus line', step: 32 },
			{ text: 'outro line', step: 64 },
		],
	};
};

const layout = track => [...track.clips].sort((a, b) => a.start - b.start).map(({ start, length }) => [start, length]);

describe('arranging sections', () => {
	test('duplicating a chorus plays it twice and moves the rest on', () => {
		const song = build();
		duplicateSection(song, 'c', BAR);
		expect(layout(song.tracks[0])).toEqual([
			[0, 2],
			[2, 1],
			[4, 1],
		]);
		expect(layout(song.tracks[1])).toEqual([
			[2, 2],
			[4, 2],
			[6, 1],
		]);
		const [, , copy] = [...song.tracks[1].clips].sort((a, b) => a.start - b.start);
		expect(copy.notes).toEqual([]);
		expect([...song.sections].sort((a, b) => a.start - b.start).map(({ name, start }) => [name, start])).toEqual([
			['Verse', 0],
			['Chorus', 2],
			['Chorus', 4],
			['Outro', 6],
		]);
		expect(song.lyrics.map(({ text, step }) => [text, step])).toEqual([
			['verse line', 0],
			['chorus line', 32],
			['chorus line', 64],
			['outro line', 96],
		]);
	});

	test('the copy is its own: changing it leaves the original alone', () => {
		const song = build();
		duplicateSection(song, 'c', BAR);
		const keys = [...song.tracks[1].clips].sort((a, b) => a.start - b.start);
		keys[1].notes[0].pitch = 72;
		expect(keys[0].notes[0].pitch).toBe(60);
	});

	test('moving the chorus before the verse swaps their music and words', () => {
		const song = build();
		expect(moveSection(song, 'c', -1, BAR)).toBe(true);
		expect(layout(song.tracks[1])).toEqual([
			[0, 2],
			[4, 1],
		]);
		const drums = [...song.tracks[0].clips].sort((a, b) => a.start - b.start);
		expect(drums.map(({ start, length }) => [start, length])).toEqual([
			[0, 1],
			[2, 2],
		]);
		expect(drums[0].notes).toEqual([{ step: 4, pitch: 1, length: 1 }]);
		expect(song.sections.find(({ id }) => id === 'c').start).toBe(0);
		expect(song.sections.find(({ id }) => id === 'v').start).toBe(2);
		expect(song.lyrics.map(({ text }) => text)).toEqual(['chorus line', 'verse line', 'outro line']);
	});

	test('the first section has nowhere earlier to go', () => {
		expect(moveSection(build(), 'v', -1, BAR)).toBe(false);
	});

	test('deleting a section closes the gap', () => {
		const song = build();
		deleteSection(song, 'c', BAR);
		expect(layout(song.tracks[0])).toEqual([[0, 2]]);
		expect(layout(song.tracks[1])).toEqual([[2, 1]]);
		expect(song.sections.map(({ id, start }) => [id, start])).toEqual([
			['v', 0],
			['o', 2],
		]);
		expect(song.lyrics.map(({ text, step }) => [text, step])).toEqual([
			['verse line', 0],
			['outro line', 32],
		]);
	});

	test('lines travel with their sections', () => {
		const song = build();
		song.tracks[1].automation = {
			volume: [
				{ step: 4, value: 0.2 },
				{ step: 40, value: 0.9 },
				{ step: 70, value: 0.5 },
			],
		};
		duplicateSection(song, 'c', BAR);
		expect(song.tracks[1].automation.volume.map(({ step }) => step)).toEqual([4, 40, 72, 102]);

		const moved = build();
		moved.tracks[1].automation = {
			pan: [
				{ step: 4, value: 0 },
				{ step: 40, value: 1 },
			],
		};
		moveSection(moved, 'c', -1, BAR);
		expect(moved.tracks[1].automation.pan).toEqual([
			{ step: 8, value: 1 },
			{ step: 36, value: 0 },
		]);

		const deleted = build();
		deleted.tracks[1].automation = {
			volume: [
				{ step: 4, value: 0.2 },
				{ step: 40, value: 0.9 },
				{ step: 70, value: 0.5 },
			],
		};
		deleteSection(deleted, 'c', BAR);
		expect(deleted.tracks[1].automation.volume.map(({ step }) => step)).toEqual([4, 38]);
	});
});
