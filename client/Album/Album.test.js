import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { FakeAudioContext } from '../testing/fakeAudio';
import { json, silentCanvas, waitFor } from '../testing/helpers';
import { createClip, createSong, createTrack } from '../engine/song';

import Album, { moved } from './Album';
import AlbumPlayer from './AlbumPlayer';

const songBody = (id, name) => {
	const song = {
		...createSong(),
		tracks: [createTrack({ clips: [createClip({ start: 0, length: 1, notes: [{ step: 0, pitch: 60, length: 1 }] })] })],
	};
	return { id, name, song };
};

let patches;

beforeEach(() => {
	global.AudioContext = FakeAudioContext;
	silentCanvas();
	patches = [];
	global.fetch = async (url, options = {}) => {
		const path = String(url).replace(/^https?:\/\/[^/]+/, '');
		if (options.method === 'PATCH') patches.push(JSON.parse(options.body));
		if (path === '/api/albums/a')
			return json({ id: 'a', name: 'First Record', cover: null, songIds: ['s1', 's2', 'gone'] });
		if (path === '/api/songs') return json([songBody('s1', 'Dino Stomp'), songBody('s2', 'Space Cats')]);
		const song = path.match(/^\/api\/songs\/(\w+)$/);
		if (song) return json(songBody(song[1], song[1]));
		return json({});
	};
});

afterEach(() => {
	document.body.innerHTML = '';
});

describe('albums', () => {
	test('moving a song up or down swaps it with its neighbor, and stops at the ends', () => {
		expect(moved(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
		expect(moved(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
	});

	test('the player plays each song in turn and stops after the last', async () => {
		const player = new AlbumPlayer();
		const started = [];
		player.engine.play = async () => started.push(player.engine.song.tracks.length && player.songIds[player.index]);
		await player.play(['s1', 's2']);
		expect(started).toEqual(['s1']);
		player.engine.dispatchEvent(new Event('ended'));
		await new Promise(resolve => setTimeout(resolve, 20));
		expect(started).toEqual(['s1', 's2']);
		player.engine.dispatchEvent(new Event('ended'));
		await new Promise(resolve => setTimeout(resolve, 20));
		expect(player.playing).toBe(false);
		player.destroy();
	});

	test('the album page lists its songs, skips missing ones, and saves a new order', async () => {
		const view = new Album({ id: 'a', appendTo: document.body });
		await waitFor(() => view.album);
		const names = [...document.querySelectorAll('.track .name')].map(each => each.textContent);
		expect(names).toEqual(['Dino Stomp', 'Space Cats']);
		await view.save({ songIds: moved(['s1', 's2'], 1, -1) });
		expect(patches.at(-1).songIds).toEqual(['s2', 's1']);
		view.destroy();
	});

	test("an album whose songs didn't load says so, rather than that it has none", async () => {
		global.fetch = async url => {
			const path = String(url).replace(/^https?:\/\/[^/]+/, '');
			if (path === '/api/albums/a') return json({ id: 'a', name: 'First Record', cover: null, songIds: ['s1'] });
			return json({ error: 'The disk is asleep' }, 500);
		};
		const view = new Album({ id: 'a', appendTo: document.body });
		await waitFor(() => document.body.textContent.includes("Couldn't load the album's songs"));
		expect(document.body.textContent).toContain("Couldn't load the album's songs");
		expect(document.body.textContent).not.toContain('No songs on it yet');
		view.destroy();
	});

	test('a rename the studio refuses shows in the dialog, and the album keeps its name', async () => {
		const view = new Album({ id: 'a', appendTo: document.body });
		await waitFor(() => view.album);
		const albumFetch = global.fetch;
		global.fetch = async (url, options = {}) =>
			options.method === 'PATCH' ? json({ error: 'The disk is full' }, 507) : albumFetch(url, options);
		view.rename();
		const field = document.querySelector('dialog input');
		field.value = 'Second Record';
		field.dispatchEvent(new Event('input', { bubbles: true }));
		field.dispatchEvent(new Event('change', { bubbles: true }));
		[...document.querySelectorAll('dialog button')].find(button => button.textContent === 'Save').click();
		await waitFor(() => document.querySelector('dialog .failure')?.textContent);
		expect(document.querySelector('dialog .failure').textContent).toContain('The disk is full');
		expect(document.body.textContent).not.toContain("Couldn't save the album");
		expect(view.album.name).toBe('First Record');
		expect(view.bar.options.heading).toBe('First Record');

		global.fetch = albumFetch;
		[...document.querySelectorAll('dialog button')].find(button => button.textContent === 'Save').click();
		await waitFor(() => view.album.name === 'Second Record');
		expect(view.bar.options.heading).toBe('Second Record');
		view.destroy();
	});

	test('the album tells the TV which song is playing, and the TV remote steps through it', async () => {
		const view = new Album({ id: 'a', appendTo: document.body });
		await waitFor(() => view.album);
		const sent = [];
		view.screens.socket = { send: message => sent.push(message), close() {} };
		const calls = [];
		view.player.play = async ids => calls.push(['play', ids]);
		view.player.next = () => calls.push(['next']);
		await view.remote('play');
		expect(calls).toEqual([['play', ['s1', 's2']]]);
		view.player.index = 0;
		view.player.song = { name: 'Dino Stomp', song: { ...createSong(), lyrics: [{ text: 'stomp' }] } };
		await view.remote('next');
		expect(calls.at(-1)).toEqual(['next']);
		view.shareSong();
		expect(sent.at(-1)).toMatchObject({
			type: 'song',
			title: 'First Record · Dino Stomp',
			lyrics: [{ text: 'stomp' }],
		});
		view.player.index = -1;
		view.player.song = null;
		view.destroy();
	});
});
