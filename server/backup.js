import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'fs';
import path from 'path';

import { normalizeFields, validateFields } from '@vanilla-bean/components/app';

const MAGIC = 'ADAB';
const VERSION = 1;
const RECORDING = /^[a-z0-9]+$/;
const BACKUP = /^adawable-\d{4}-\d{2}-\d{2}\.adawable-backup$/;
const COLLECTIONS = ['songs', 'albums', 'sounds'];

const recordingsIn = folder => (existsSync(folder) ? readdirSync(folder).filter(name => RECORDING.test(name)) : []);

/**
 * Everything the studio keeps, as one stream: a short header, the songs, albums and sounds as JSON with a table of
 * where each recording sits, then the recordings' bytes straight off the disk, so a big collection never has to fit
 * in memory
 */
export const backupStream = ({ db, audioFolder }) => {
	const files = [];
	let offset = 0;
	for (const id of recordingsIn(audioFolder)) {
		const { size } = statSync(path.join(audioFolder, id));
		files.push({ id, offset, length: size });
		offset += size;
	}
	const contents = Object.fromEntries(COLLECTIONS.map(name => [name, db.data[name] || {}]));
	const json = new TextEncoder().encode(JSON.stringify({ version: VERSION, made: Date.now(), ...contents, files }));
	const header = new Uint8Array(12);
	header.set(new TextEncoder().encode(MAGIC));
	new DataView(header.buffer).setUint32(4, VERSION, true);
	new DataView(header.buffer).setUint32(8, json.byteLength, true);

	return new ReadableStream({
		async start(controller) {
			controller.enqueue(header);
			controller.enqueue(json);
			for (const { id } of files) {
				const reader = Bun.file(path.join(audioFolder, id)).stream().getReader();
				for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) controller.enqueue(chunk.value);
			}
			controller.close();
		},
	});
};

/** A problem with the file itself, answered as a 400 with the reason rather than a server error */
const refuse = message => Object.assign(new Error(message), { status: 400 });

export const readBackup = buffer => {
	const bytes = new Uint8Array(buffer);
	if (bytes.length < 12 || new TextDecoder().decode(bytes.subarray(0, 4)) !== MAGIC)
		throw refuse("That isn't an adawable backup");
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (view.getUint32(4, true) > VERSION) throw refuse('That backup is from a newer adawable');
	const length = view.getUint32(8, true);
	const contents = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + length)));
	const start = 12 + length;
	for (const { offset, length: size } of contents.files || []) {
		if (start + offset + size > bytes.length) throw refuse('That backup is cut short');
	}
	return { contents, recording: ({ offset, length: size }) => bytes.subarray(start + offset, start + offset + size) };
};

/**
 * Adds what a backup has that the studio doesn't: songs, albums and sounds by id, recordings by file. Nothing already
 * here is changed or removed, so restoring twice, or onto a studio with songs of its own, is safe.
 */
export const restoreBackup = async ({ db, audioFolder, buffer, fields }) => {
	const { contents, recording } = readBackup(buffer);
	const counts = { songs: 0, albums: 0, sounds: 0, recordings: 0, skipped: 0 };

	mkdirSync(audioFolder, { recursive: true });
	for (const file of contents.files || []) {
		const target = path.join(audioFolder, file.id);
		if (!RECORDING.test(file.id) || existsSync(target)) {
			counts.skipped++;
			continue;
		}
		await Bun.write(target, recording(file));
		counts.recordings++;
	}

	for (const name of COLLECTIONS) {
		const known = normalizeFields(fields[name]);
		db.data[name] ??= {};
		for (const [id, record] of Object.entries(contents[name] || {})) {
			if (Object.hasOwn(db.data[name], id) || id === '__proto__' || id === 'constructor') {
				counts.skipped++;
				continue;
			}
			const kept = validateFields(known, record);
			db.data[name][id] = { ...kept, id, ...(Number.isInteger(record._v) && { _v: record._v }) };
			counts[name]++;
		}
	}
	await db.write();
	return counts;
};

/** Writes a stream to a file a chunk at a time, so a backup bigger than memory still fits */
export const saveStream = async (stream, file) => {
	const writer = Bun.file(file).writer();
	for await (const chunk of stream) writer.write(chunk);
	await writer.end();
};

export const backupName = (date = new Date()) => {
	const pad = number => String(number).padStart(2, '0');
	return `adawable-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.adawable-backup`;
};

export const listBackups = folder =>
	existsSync(folder)
		? readdirSync(folder)
				.filter(name => BACKUP.test(name))
				.sort()
				.reverse()
				.map(name => ({
					name,
					size: statSync(path.join(folder, name)).size,
					made: statSync(path.join(folder, name)).mtimeMs,
				}))
		: [];

/** What the studio holds right now, cheaply: when it was saved and which recordings it has */
const fingerprint = ({ dbPath, audioFolder }) =>
	`${existsSync(dbPath) ? statSync(dbPath).mtimeMs : 0}:${recordingsIn(audioFolder).join(',')}`;

/**
 * A backup each night at `hour`, or within the hour after the computer wakes if it slept through it. A night with
 * nothing new since the last backup is skipped, and only the newest `keep` are kept.
 */
export const nightlyBackups = ({ db, dbPath, audioFolder, folder, hour = 3, keep = 7, now = () => new Date() }) => {
	let lastFingerprint = null;

	const run = async () => {
		const today = now();
		const name = backupName(today);
		const backups = listBackups(folder);
		if (backups.some(backup => backup.name === name) || today.getHours() < hour) return null;
		const current = fingerprint({ dbPath, audioFolder });
		if (current === lastFingerprint && backups.length) return null;
		mkdirSync(folder, { recursive: true });
		await saveStream(backupStream({ db, audioFolder }), path.join(folder, name));
		lastFingerprint = current;
		for (const old of listBackups(folder).slice(keep)) unlinkSync(path.join(folder, old.name));
		return name;
	};

	const timer = setInterval(
		() => run().catch(error => console.error(`Nightly backup failed: ${error.message}`)),
		60 * 60 * 1000,
	);
	return { run, stop: () => clearInterval(timer) };
};
