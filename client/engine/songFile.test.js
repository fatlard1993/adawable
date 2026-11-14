import { describe, expect, test } from 'bun:test';

import { packSong, recordingIds, remapRecordings, unpackSong } from './songFile';
import { createClip, createSong, createTrack } from './song';

const songWithRecordings = () => {
	const song = createSong();
	song.lyrics = [{ text: 'la la', step: 0 }];
	song.tracks.push(
		createTrack({
			kind: 'audio',
			clips: [
				createClip({
					start: 0,
					length: 2,
					audio: { id: 'one', trim: 0.2 },
					takes: [
						{ id: 'one', trim: 0.2 },
						{ id: 'one', trim: 4.2 },
					],
				}),
				createClip({ start: 2, length: 1, audio: { id: 'two', trim: 0 } }),
			],
		}),
	);
	return song;
};

describe('song files', () => {
	test('finds each recording once', () => {
		expect(recordingIds(songWithRecordings())).toEqual(['one', 'two']);
	});

	test('packs and unpacks a song with its recordings byte for byte', async () => {
		const song = songWithRecordings();
		const recordings = new Map([
			['one', new Uint8Array([1, 2, 3]).buffer],
			['two', new Uint8Array([9, 8]).buffer],
		]);
		const file = packSong({ name: 'Dino Stomp', song }, recordings);
		const opened = unpackSong(await file.arrayBuffer());
		expect(opened.name).toBe('Dino Stomp');
		expect(opened.song).toEqual(song);
		expect([...new Uint8Array(opened.files.get('one'))]).toEqual([1, 2, 3]);
		expect([...new Uint8Array(opened.files.get('two'))]).toEqual([9, 8]);
	});

	test('points clips and takes at the recordings new home', () => {
		const song = remapRecordings(songWithRecordings(), new Map([['one', 'uno']]));
		const [first, second] = song.tracks.at(-1).clips;
		expect(first.audio.id).toBe('uno');
		expect(first.takes.map(({ id }) => id)).toEqual(['uno', 'uno']);
		expect(second.audio.id).toBe('two');
	});

	test('refuses files that are not songs', () => {
		expect(() => unpackSong(new TextEncoder().encode('hello world!!').buffer)).toThrow("isn't an adawable song file");
	});
});
