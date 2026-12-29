import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, test } from 'bun:test';

import { backupName, backupStream, listBackups, nightlyBackups, readBackup, restoreBackup } from './backup';

const fields = {
	songs: { name: { type: 'string', required: true }, song: { type: 'object' }, updated: { type: 'number' } },
	albums: { name: { type: 'string', required: true }, songIds: { type: 'stringArray' } },
	sounds: { name: { type: 'string', required: true }, audioId: { type: 'string' }, key: { type: 'string' } },
};

const studio = () => {
	const folder = mkdtempSync(path.join(os.tmpdir(), 'adawable-backup-'));
	const audioFolder = path.join(folder, 'audio');
	const db = { data: { songs: {}, albums: {}, sounds: {} }, writes: 0, write: async () => db.writes++ };
	return { folder, audioFolder, db };
};

const read = async stream => new Uint8Array(await new Response(stream).arrayBuffer());

describe('backups', () => {
	test('carry every song, album, sound and recording into another studio, byte for byte', async () => {
		const from = studio();
		from.db.data.songs.s1 = { id: 's1', name: 'Dino Stomp', song: { bpm: 112 }, updated: 1, _v: 4 };
		from.db.data.albums.a1 = { id: 'a1', name: 'First Record', songIds: ['s1'] };
		from.db.data.sounds.x1 = { id: 'x1', name: 'Goat', audioId: 'goat1' };
		await Bun.write(path.join(from.audioFolder, 'goat1'), new Uint8Array([1, 2, 3]));
		await Bun.write(path.join(from.audioFolder, 'take2'), new Uint8Array([9]));

		const backup = await read(backupStream(from));
		const to = studio();
		const counts = await restoreBackup({ ...to, buffer: backup, fields });

		expect(counts).toEqual({ songs: 1, albums: 1, sounds: 1, recordings: 2, skipped: 0 });
		expect(to.db.data.songs.s1).toEqual({ id: 's1', name: 'Dino Stomp', song: { bpm: 112 }, updated: 1, _v: 4 });
		expect([...readFileSync(path.join(to.audioFolder, 'goat1'))]).toEqual([1, 2, 3]);
		expect(to.db.writes).toBe(1);
	});

	test('records with ids the store could never open are skipped', async () => {
		const from = studio();
		from.db.data.songs.prototype = { id: 'prototype', name: 'Sneaky', song: {}, updated: 1 };
		from.db.data.songs[''] = { id: '', name: 'Blank', song: {}, updated: 1 };
		const to = studio();
		const counts = await restoreBackup({ ...to, buffer: await read(backupStream(from)), fields });
		expect(counts).toMatchObject({ songs: 0, skipped: 2 });
	});

	test('a backup whose list is not a list is refused as a bad file, not a crash', async () => {
		const header = json => {
			const text = new TextEncoder().encode(json);
			const bytes = new Uint8Array(12 + text.length);
			bytes.set(new TextEncoder().encode('ADAB'));
			new DataView(bytes.buffer).setUint32(4, 1, true);
			new DataView(bytes.buffer).setUint32(8, text.length, true);
			bytes.set(text, 12);
			return bytes;
		};
		for (const json of ['null', '{"files":{}}', '{"songs":3}', '{not json'])
			expect(() => readBackup(header(json))).toThrow(expect.objectContaining({ status: 400 }));
	});

	test('refuses files that are not backups', () => {
		expect(() => readBackup(new TextEncoder().encode('hello there!').buffer)).toThrow("isn't an adawable backup");
	});

	test('the nights are listed newest first, each the size of its songs and recordings together', async () => {
		const live = studio();
		await Bun.write(path.join(live.audioFolder, 'take1'), new Uint8Array(4096));
		const dbPath = path.join(live.folder, 'songs.json');
		const folder = path.join(live.folder, 'backups');
		for (const day of [14, 15]) {
			writeFileSync(dbPath, `{"day":${day}}`);
			await Bun.write(path.join(live.audioFolder, `new${day}`), new Uint8Array([1]));
			const nightly = nightlyBackups({ ...live, dbPath, folder, hour: 3, now: () => new Date(2026, 10, day, 4) });
			nightly.stop();
			await nightly.run();
		}
		const nights = listBackups(folder);
		expect(nights.map(({ name }) => name)).toEqual([
			backupName(new Date(2026, 10, 15)),
			backupName(new Date(2026, 10, 14)),
		]);
		expect(nights[0].size).toBeGreaterThan(4096);
		expect(nights[0].size).toBeLessThan(4096 * 2);
	});
});
