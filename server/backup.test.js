import { mkdtempSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, test } from 'bun:test';

import {
	backupName,
	backupStream,
	listBackups,
	nightlyBackups,
	nightlyStream,
	readBackup,
	restoreBackup,
} from './backup';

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

	test('a made sound restored from a backup keeps its sound but not its claim to be what some words made', async () => {
		const from = studio();
		from.db.data.sounds.x1 = { id: 'x1', name: 'pots and pans: Kick', audioId: 'k1', key: 'eleven:abc' };
		from.db.data.sounds.x2 = { id: 'x2', name: 'Goat', audioId: 'g1', key: 'phone-take-7' };
		const to = studio();
		await restoreBackup({ ...to, buffer: await read(backupStream(from)), fields });
		expect(to.db.data.sounds.x1).toEqual({ id: 'x1', name: 'pots and pans: Kick', audioId: 'k1' });
		expect(to.db.data.sounds.x2.key).toBe('phone-take-7');
	});

	test('restoring never changes what is already here, so twice is safe', async () => {
		const from = studio();
		from.db.data.songs.s1 = { id: 's1', name: 'From the backup', song: {}, updated: 1 };
		const backup = await read(backupStream(from));
		const to = studio();
		to.db.data.songs.s1 = { id: 's1', name: 'Already here', song: {}, updated: 2 };
		const counts = await restoreBackup({ ...to, buffer: backup, fields });
		expect(counts.skipped).toBe(1);
		expect(to.db.data.songs.s1.name).toBe('Already here');
	});

	test('a backup with one bad record restores nothing at all', async () => {
		const from = studio();
		from.db.data.songs.s1 = { id: 's1', name: 'Fine', song: {}, updated: 1 };
		from.db.data.songs.s2 = { id: 's2', song: {}, updated: 2 };
		await Bun.write(path.join(from.audioFolder, 'take1'), new Uint8Array([1]));
		const backup = await read(backupStream(from));
		const to = studio();
		const failure = await restoreBackup({ ...to, buffer: backup, fields }).catch(error => error);
		expect(failure.status).toBe(400);
		expect(to.db.data.songs).toEqual({});
		expect(to.db.writes).toBe(0);
		expect(() => readFileSync(path.join(to.audioFolder, 'take1'))).toThrow();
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

	test('refuses files that are not backups, or are cut short', async () => {
		expect(() => readBackup(new TextEncoder().encode('hello there!').buffer)).toThrow("isn't an adawable backup");
		const from = studio();
		await Bun.write(path.join(from.audioFolder, 'take1'), new Uint8Array(100));
		const backup = await read(backupStream(from));
		expect(() => readBackup(backup.slice(0, backup.length - 10).buffer)).toThrow('cut short');
	});

	test('nightly: one a day after the hour, skipped when nothing changed, oldest dropped past the limit', async () => {
		const live = studio();
		await Bun.write(path.join(live.audioFolder, 'take1'), new Uint8Array(2048).fill(7));
		const dbPath = path.join(live.folder, 'songs.json');
		writeFileSync(dbPath, '{}');
		const folder = path.join(live.folder, 'backups');
		let clock = new Date(2026, 10, 14, 2, 0);
		const nightly = nightlyBackups({ ...live, dbPath, folder, hour: 3, keep: 2, now: () => clock });
		nightly.stop();

		expect(await nightly.run()).toBeNull();
		clock = new Date(2026, 10, 14, 3, 5);
		expect(await nightly.run()).toBe(backupName(clock));
		expect(await nightly.run()).toBeNull();

		clock = new Date(2026, 10, 15, 4, 0);
		expect(await nightly.run()).toBeNull();
		const afterRestart = nightlyBackups({ ...live, dbPath, folder, hour: 3, keep: 2, now: () => clock });
		afterRestart.stop();
		expect(await afterRestart.run()).toBeNull();

		writeFileSync(dbPath, '{"changed":true}');
		clock = new Date(2026, 10, 16, 4, 0);
		expect(await nightly.run()).toBe(backupName(clock));
		await Bun.write(path.join(live.audioFolder, 'new1'), new Uint8Array([1]));
		clock = new Date(2026, 10, 17, 4, 0);
		await nightly.run();
		expect(listBackups(folder).map(({ name }) => name)).toEqual([
			backupName(clock),
			backupName(new Date(2026, 10, 16)),
		]);
	});

	test('each recording is kept once for every night, linked rather than copied, and outlives the original', async () => {
		const live = studio();
		const take = path.join(live.audioFolder, 'take1');
		await Bun.write(take, new Uint8Array(4096).fill(3));
		const dbPath = path.join(live.folder, 'songs.json');
		const folder = path.join(live.folder, 'backups');
		live.db.data.songs.s1 = { id: 's1', name: 'Dino Stomp', song: {}, updated: 1 };
		let clock = new Date(2026, 10, 14, 4, 0);
		const nightly = nightlyBackups({ ...live, dbPath, folder, hour: 3, keep: 2, now: () => clock });
		nightly.stop();

		await nightly.run();
		writeFileSync(dbPath, '{"changed":true}');
		clock = new Date(2026, 10, 15, 4, 0);
		await nightly.run();

		const kept = path.join(folder, 'recordings', 'take1');
		expect(statSync(kept).ino).toBe(statSync(take).ino);
		expect(readdirSync(path.join(folder, 'recordings'))).toEqual(['take1']);
		const [newest] = listBackups(folder);
		expect(newest.size).toBeGreaterThan(4096);
		expect(newest.size).toBeLessThan(4096 * 2);

		unlinkSync(take);
		const download = await read(nightlyStream(folder, newest.name));
		const restored = studio();
		const counts = await restoreBackup({ ...restored, buffer: download, fields });
		expect(counts).toMatchObject({ songs: 1, recordings: 1 });
		expect(readFileSync(path.join(restored.audioFolder, 'take1'))).toEqual(Buffer.from(new Uint8Array(4096).fill(3)));
	});

	test('recordings no remaining night uses are let go', async () => {
		const live = studio();
		await Bun.write(path.join(live.audioFolder, 'old1'), new Uint8Array([1]));
		const dbPath = path.join(live.folder, 'songs.json');
		const folder = path.join(live.folder, 'backups');
		let clock = new Date(2026, 10, 14, 4, 0);
		const nightly = nightlyBackups({ ...live, dbPath, folder, hour: 3, keep: 1, now: () => clock });
		nightly.stop();
		await nightly.run();
		unlinkSync(path.join(live.audioFolder, 'old1'));
		await Bun.write(path.join(live.audioFolder, 'new1'), new Uint8Array([2]));
		clock = new Date(2026, 10, 15, 4, 0);
		await nightly.run();
		expect(readdirSync(path.join(folder, 'recordings'))).toEqual(['new1']);
		expect(nightlyStream(folder, backupName(new Date(2026, 10, 14)))).toBeNull();
	});
});
