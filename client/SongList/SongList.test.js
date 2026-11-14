import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { createClip, createSong, createTrack } from '../engine/song';
import { packSong } from '../engine/songFile';

import { importSongFile } from './SongList';

let requests;

beforeEach(() => {
	requests = [];
	global.fetch = async (url, options = {}) => {
		const path = String(url);
		requests.push({ path, method: options.method || 'GET', body: options.body });
		if (path.endsWith('/api/audio')) return Response.json({ id: `stored${requests.length}` }, { status: 201 });
		if (path.endsWith('/api/songs') && options.method === 'POST')
			return Response.json({ id: 'new', ...JSON.parse(options.body) }, { status: 201 });
		return Response.json([]);
	};
});

afterEach(() => {
	document.body.innerHTML = '';
});

describe('opening a song file', () => {
	test('stores the recordings, then the song pointing at them, and opens it', async () => {
		const song = createSong();
		song.tracks.push(
			createTrack({ kind: 'audio', clips: [createClip({ start: 0, length: 1, audio: { id: 'away', trim: 0 } })] }),
		);
		const blob = packSong({ name: 'Road Trip', song }, new Map([['away', new Uint8Array([4, 5, 6]).buffer]]));
		const file = new File([await blob.arrayBuffer()], 'Road Trip.adawable');

		await importSongFile(file);

		expect(requests.map(({ path, method }) => `${method} ${path.replace(/^https?:\/\/[^/]+/, '')}`)).toEqual([
			'POST /api/audio',
			'POST /api/songs',
		]);
		const created = JSON.parse(requests[1].body);
		expect(created.name).toBe('Road Trip');
		expect(created.song.tracks.at(-1).clips[0].audio.id).toBe('stored1');
		expect(window.location.hash).toBe('#/songs/new');
	});
});
