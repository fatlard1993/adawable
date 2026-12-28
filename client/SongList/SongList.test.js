import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { createClip, createSong, createTrack } from '../engine/song';
import { packSong } from '../engine/songFile';

import { waitFor } from '../testing/helpers';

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

describe('the song list', () => {
	test("albums that didn't load are reported, not just left off the shelf", async () => {
		const { default: SongList } = await import('./SongList');
		global.fetch = async url => {
			if (String(url).endsWith('/api/albums')) return Response.json({ error: 'The disk is asleep' }, { status: 500 });
			return Response.json([{ id: 's', name: 'Dino Stomp', song: {} }]);
		};
		const list = new SongList({ appendTo: document.body });
		await waitFor(() => document.body.textContent.includes("Couldn't load your albums"));
		expect(document.body.textContent).toContain("Couldn't load your albums");
		expect(document.body.textContent).toContain('Dino Stomp');
		list.destroy();
	});
});

describe('backups from the song list', () => {
	test('the Backup button is in the bar, and opens the nightly backups', async () => {
		const { default: SongList } = await import('./SongList');
		const list = new SongList({ appendTo: document.body });
		const button = [...document.querySelectorAll('button')].find(each => each.textContent.includes('Backup'));
		expect(button).toBeDefined();
		button.click();
		await waitFor(() => document.body.textContent.includes('No nightly backups yet'));
		expect(document.body.textContent).toContain('Download a backup now');
		// Inside the button, its click would open the menu again behind the file picker
		expect(button.contains(list.restoreInput.elem)).toBe(false);
		list.destroy();
	});

	test('restoring says what came back and what was already here', async () => {
		const { default: SongList } = await import('./SongList');
		global.fetch = async url => {
			if (String(url).endsWith('/api/restore'))
				return Response.json({ songs: 2, albums: 0, sounds: 1, recordings: 3, skipped: 1 });
			return Response.json([]);
		};
		const list = new SongList({ appendTo: document.body });
		await list.restore(new File(['x'], 'family.adawable-backup'));
		expect(document.body.textContent).toContain('Restored 2 songs, 1 sound, 3 recordings (1 already here)');
		list.destroy();
	});

	test("a backup list that didn't load says so rather than showing none", async () => {
		const { default: SongList } = await import('./SongList');
		global.fetch = async url => {
			if (String(url).endsWith('/api/backups')) return new Response('', { status: 503 });
			return Response.json([]);
		};
		const list = new SongList({ appendTo: document.body });
		await list.openBackups(list.elem);
		expect(document.body.textContent).toContain("Couldn't list the backups: The studio said 503");
		expect(document.body.textContent).not.toContain('No nightly backups yet');
		list.destroy();
	});
});
