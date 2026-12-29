import { mkdtempSync, readdirSync, statSync } from 'fs';
import os from 'os';
import path from 'path';
import { isDeepStrictEqual } from 'util';

import { fetch, sleep, write } from 'bun';
import { createStore, openDatabase } from '@vanilla-bean/components/app';

import History from '../client/engine/history';
import { createClip, createSong, createTrack } from '../client/engine/song';
import { FakeAudioContext } from '../client/testing/fakeAudio';
import { waitFor } from '../client/testing/helpers';

export { waitFor };

/** What the documents here run against, in place of a browser's audio, a disk of songs and a phone on the Wi-Fi */

/** Web Audio with a clock set by hand; answers every context made since, the newest last */
export const audio = () => {
	const made = [];
	globalThis.AudioContext = class extends FakeAudioContext {
		constructor({ latencyHint } = {}) {
			super();
			this.latencyHint = latencyHint;
			made.push(this);
		}

		close() {
			this.closed = true;
		}
	};
	return made;
};

/** A song at 120 bpm, where a step is an eighth of a second and a bar is two seconds, with no loop */
export const song = (tracks = [], rest = {}) => ({
	...createSong(),
	bpm: 120,
	loop: { on: false, start: 0, end: 4 },
	tracks,
	...rest,
});

/** A synth track with one clip, a note on each of the steps given */
export const notes = (steps, clip = {}) =>
	createTrack({
		clips: [createClip({ length: 4, notes: steps.map(step => ({ step, pitch: 60, length: 1 })), ...clip })],
	});

/** A microphone track holding the clips given */
export const mic = (...clips) => createTrack({ kind: 'audio', clips: clips.map(createClip) });

/** What an engine says under one name, as it says it: each event's detail */
export const said = (engine, name) => {
	const details = [];
	engine.addEventListener(name, ({ detail }) => details.push(detail));
	return details;
};

/** Moves the clock on in small steps, the scheduler keeping up */
export const listen = (engine, until) => {
	for (let time = engine.context.currentTime; time <= until; time += 0.05) {
		engine.context.currentTime = time;
		engine.tick();
	}
};

let unhook = [];

/** One song in a versioned store like the server's, answering every screen's saves; `sent` is each save's body, `deaf` loses the answers */
export const library = async () => {
	unhook.forEach(cleanup => cleanup());
	unhook = [];
	localStorage.clear();
	const store = createStore({
		db: { data: {}, write: async () => {} },
		versioned: true,
		fields: { song: { type: 'object' }, updated: { type: 'number' } },
	});
	const { id } = await store.create({ song: { bpm: 100, tracks: [] } });
	const shelf = {
		sent: [],
		broken: false,
		deaf: false,
		answering: null,
		get song() {
			return store.read({ id }).song;
		},
	};
	globalThis.fetch = async (url, { body, keepalive = false }) => {
		const save = JSON.parse(body);
		shelf.sent.push({ ...save, keepalive });
		if (shelf.broken) return Response.json({ error: 'The disk is full' }, { status: 500 });
		const answer = await store.update({ id, update: save }).then(
			saved => Response.json(saved),
			({ current }) => Response.json({ error: 'Changed', _conflict: true, current }, { status: 409 }),
		);
		await shelf.answering;
		if (shelf.deaf) throw new TypeError('Failed to fetch');
		return answer;
	};
	/** A screen with the song open, saving the way `saving` does */
	shelf.open = saving => {
		const record = structuredClone(store.read({ id }));
		return Object.assign(Object.create(saving), {
			record,
			song: record.song,
			history: new History(),
			checkpoint() {
				this.history.record(this.song);
			},
			restore(restored) {
				this.song = restored;
			},
			addCleanup: (name, cleanup) => unhook.push(cleanup),
		});
	};
	return shelf;
};

/** The toasts on the page that say something */
export const toasts = words =>
	[...document.querySelectorAll('[popover]')].filter(({ textContent }) => textContent.includes(words));

/** Taps a toast away once it has opened, touching none of its buttons */
export const tapAway = async words => {
	const [toast] = toasts(words);
	await waitFor(() => toast.matches(':popover-open'));
	toast.click();
	await sleep(20);
};

/** Presses a button by what it says */
export const press = async words => {
	[...document.querySelectorAll('button')].find(({ textContent }) => textContent.includes(words)).click();
	await sleep(20);
};

/** A studio's data folder, with its recordings and an open database */
export const studio = async ({ songs = {}, sounds = {}, recordings = {} } = {}) => {
	const folder = mkdtempSync(path.join(os.tmpdir(), 'adawable-lld-'));
	const audioFolder = path.join(folder, 'audio');
	for (const [id, bytes] of Object.entries(recordings)) await write(path.join(audioFolder, id), new Uint8Array(bytes));
	const open = () =>
		openDatabase({ path: path.join(folder, 'songs.json'), defaults: { songs: {}, albums: {}, sounds: {} } });
	const db = await open();
	Object.assign(db.data, { songs, sounds });
	await db.write();
	return {
		folder,
		audioFolder,
		db,
		backups: path.join(folder, 'backups'),
		fields: {
			songs: { name: { type: 'string', required: true }, song: { type: 'object' } },
			albums: { name: { type: 'string', required: true } },
			sounds: { name: { type: 'string', required: true }, audioId: { type: 'string' }, key: { type: 'string' } },
		},
		async restart() {
			this.db = await open();
		},
		files: (inside = 'audio') => {
			try {
				return readdirSync(path.join(folder, inside)).sort();
			} catch {
				return [];
			}
		},
		/** Whether two names in the folder are one file on the disk */
		linked: (one, other) => isDeepStrictEqual(statSync(path.join(folder, one)), statSync(path.join(folder, other))),
	};
};

/** Runs the nightly backup of a studio at an hour of a day in November */
export const night = async (nightlyBackups, home, day, hour = 3, keep = 7) => {
	const nightly = nightlyBackups({
		db: home.db,
		audioFolder: home.audioFolder,
		folder: home.backups,
		keep,
		now: () => new Date(2026, 10, day, hour),
	});
	nightly.stop();
	return nightly.run();
};

export const bytesOf = async stream => new Uint8Array(await new Response(stream).arrayBuffer());

/** The device a request came from */
export const from = address => ({ requestIP: () => ({ address }) });

/** Has the server answer with Bun's own Response; the test setup's browser one drops the cookies it sets */
export const serverAnswers = async () => {
	globalThis.Response = (await fetch('data:,')).constructor;
};

/** A request as Bun hands one to the server; the test setup's browser one drops the cookie header */
export const ask = (route, { cookie, passcode, secure = false, length } = {}) => {
	const headers = { cookie: cookie?.split(';')[0], 'content-length': length };
	return {
		url: `${secure ? 'https' : 'http'}://192.168.1.20:${secure ? 8037 : 8036}${route}`,
		method: passcode === undefined ? 'GET' : 'POST',
		headers: { get: name => headers[name.toLowerCase()] ?? null },
		json: async () => ({ passcode }),
	};
};
