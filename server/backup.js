import {
	copyFileSync,
	existsSync,
	linkSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	renameSync,
	statSync,
	unlinkSync,
	writeFileSync,
} from 'fs';
import path from 'path';

import { isSafeKey, normalizeFields, validateFields } from '@vanilla-bean/components/app';
import Log from '@vanilla-bean/log';

const log = new Log({ tag: 'backup' });

const MAGIC = 'ADAB';
const VERSION = 1;
const RECORDING = /^[a-z0-9]+$/;
const SNAPSHOT = /^adawable-\d{4}-\d{2}-\d{2}\.json$/;
const KEPT_RECORDINGS = 'recordings';
const COLLECTIONS = ['songs', 'albums', 'sounds'];

const recordingsIn = folder => (existsSync(folder) ? readdirSync(folder).filter(name => RECORDING.test(name)) : []);

const contentsOf = db => Object.fromEntries(COLLECTIONS.map(name => [name, db.data[name] || {}]));

/**
 * A backup as one stream: a short header, the songs, albums and sounds as JSON with a table of where each recording
 * sits, then the recordings' bytes straight off the disk, so a big collection never has to fit in memory
 */
const streamBackup = ({ contents, made, ids, folder }) => {
	const files = [];
	let offset = 0;
	for (const id of ids) {
		const file = path.join(folder, id);
		if (!existsSync(file)) continue;
		const { size } = statSync(file);
		files.push({ id, offset, length: size });
		offset += size;
	}
	const json = new TextEncoder().encode(JSON.stringify({ version: VERSION, made, ...contents, files }));
	const header = new Uint8Array(12);
	header.set(new TextEncoder().encode(MAGIC));
	new DataView(header.buffer).setUint32(4, VERSION, true);
	new DataView(header.buffer).setUint32(8, json.byteLength, true);

	return new ReadableStream({
		async start(controller) {
			controller.enqueue(header);
			controller.enqueue(json);
			for (const { id } of files) {
				const reader = Bun.file(path.join(folder, id)).stream().getReader();
				for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) controller.enqueue(chunk.value);
			}
			controller.close();
		},
	});
};

/** Everything the studio keeps right now, to download */
export const backupStream = ({ db, audioFolder }) =>
	streamBackup({ contents: contentsOf(db), made: Date.now(), ids: recordingsIn(audioFolder), folder: audioFolder });

/** A problem with the file itself, answered as a 400 with the reason rather than a server error */
const refuse = message => Object.assign(new Error(message), { status: 400 });

export const readBackup = buffer => {
	const bytes = new Uint8Array(buffer);
	if (bytes.length < 12 || new TextDecoder().decode(bytes.subarray(0, 4)) !== MAGIC)
		throw refuse("That isn't an adawable backup");
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (view.getUint32(4, true) > VERSION) throw refuse('That backup is from a newer adawable');
	const length = view.getUint32(8, true);
	let contents;
	try {
		contents = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + length)));
	} catch {
		throw refuse("That backup's list of songs can't be read");
	}
	const listed = value => value === undefined || (value && typeof value === 'object');
	if (!contents || typeof contents !== 'object' || !COLLECTIONS.every(name => listed(contents[name])))
		throw refuse("That backup's list of songs can't be read");
	if (contents.files !== undefined && !Array.isArray(contents.files)) throw refuse("That backup's files can't be read");
	const start = 12 + length;
	for (const { offset, length: size } of contents.files || []) {
		if (!(offset >= 0 && size >= 0) || start + offset + size > bytes.length) throw refuse('That backup is cut short');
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

	const adding = [];
	for (const name of COLLECTIONS) {
		const known = normalizeFields(fields[name]);
		for (const [id, record] of Object.entries(contents[name] || {})) {
			if (!isSafeKey(id) || Object.hasOwn(db.data[name] || {}, id)) {
				counts.skipped++;
				continue;
			}
			let kept;
			try {
				kept = validateFields(known, record);
			} catch (error) {
				throw refuse(`Something in that backup can't be restored: ${error.message}`);
			}
			// A made sound's key says "ElevenLabs made this from these words", which a backup from elsewhere can't vouch for;
			// without it the sound is kept, and asking for the words again makes it fresh
			if (name === 'sounds' && kept.key?.startsWith('eleven:')) delete kept.key;
			adding.push([name, id, { ...kept, id, ...(Number.isInteger(record._v) && { _v: record._v }) }]);
		}
	}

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

	for (const [name, id, record] of adding) {
		db.data[name] ??= {};
		db.data[name][id] = record;
		counts[name]++;
	}
	await db.write();
	return counts;
};

const day = date => {
	const pad = number => String(number).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** What a backup file is called when downloaded */
export const backupName = (date = new Date()) => `adawable-${day(date)}.adawable-backup`;

const snapshotName = date => `adawable-${day(date)}.json`;

/** A night's snapshot, or null when there is none or it was cut short */
const readSnapshot = (folder, name) => {
	try {
		return JSON.parse(readFileSync(path.join(folder, name), 'utf8'));
	} catch (error) {
		if (error instanceof SyntaxError || error.code === 'ENOENT') return null;
		throw error;
	}
};

/** The nights that can be read, newest first */
const nightsIn = folder =>
	(existsSync(folder) ? readdirSync(folder) : [])
		.filter(name => SNAPSHOT.test(name))
		.sort()
		.reverse()
		.map(name => ({ name, snapshot: readSnapshot(folder, name) }))
		.filter(({ snapshot }) => snapshot);

/** Writes a file under another name and gives it its own once it's on the disk, so a power failure never leaves half */
const writeWhole = (file, text) => {
	const partial = `${file}.partial`;
	writeFileSync(partial, text, { flush: true });
	renameSync(partial, file);
};

/** The nightly backups, newest first, each with the size its download will be */
export const listBackups = folder => {
	const kept = path.join(folder, KEPT_RECORDINGS);
	return nightsIn(folder).map(({ name, snapshot }) => {
		const recordings = snapshot.files.reduce(
			(total, id) => total + (existsSync(path.join(kept, id)) ? statSync(path.join(kept, id)).size : 0),
			0,
		);
		return {
			name: name.replace(/\.json$/, '.adawable-backup'),
			size: statSync(path.join(folder, name)).size + recordings,
			made: snapshot.made,
		};
	});
};

/** A nightly backup as the same single file a download-now gives, put together from its snapshot and the kept recordings */
export const nightlyStream = (folder, name) => {
	const snapshotFile = name.replace(/\.adawable-backup$/, '.json');
	const snapshot = SNAPSHOT.test(snapshotFile) && readSnapshot(folder, snapshotFile);
	if (!snapshot) return null;
	const { made, files, fingerprint: _, ...contents } = snapshot;
	return streamBackup({ contents, made, ids: files, folder: path.join(folder, KEPT_RECORDINGS) });
};

/**
 * Keeps one copy of a recording for the backups. Recordings never change once saved, so a hard link costs no space
 * and still holds the sound if the original is deleted; across drives it falls back to a copy.
 */
const keepRecording = (from, to) => {
	if (existsSync(to)) return;
	try {
		linkSync(from, to);
	} catch {
		copyFileSync(from, to);
	}
};

/** What the studio holds right now, short enough to compare: its songs, albums and sounds, and which recordings it has */
const fingerprint = ({ db, audioFolder }) =>
	Bun.hash(JSON.stringify([contentsOf(db), recordingsIn(audioFolder).sort()])).toString(36);

/**
 * A backup each night at `hour`, or within the hour after the computer wakes if it slept through it. Each night is a
 * small snapshot of the songs, albums and sounds; every recording is kept once, beside them, however many nights use
 * it. A night with nothing new is skipped; past `keep` nights the oldest go, with recordings no remaining night uses.
 */
export const nightlyBackups = ({ db, audioFolder, folder, hour = 3, keep = 7, now = () => new Date() }) => {
	const prune = () => {
		const nights = nightsIn(folder);
		for (const { name } of nights.slice(keep)) unlinkSync(path.join(folder, name));
		const used = new Set(nights.slice(0, keep).flatMap(({ snapshot }) => snapshot.files));
		const kept = path.join(folder, KEPT_RECORDINGS);
		for (const id of recordingsIn(kept)) if (!used.has(id)) unlinkSync(path.join(kept, id));
	};

	const run = async () => {
		const today = now();
		const name = snapshotName(today);
		if (today.getHours() < hour || readSnapshot(folder, name)) return null;
		const current = fingerprint({ db, audioFolder });
		if (current === nightsIn(folder)[0]?.snapshot.fingerprint) return null;

		const kept = path.join(folder, KEPT_RECORDINGS);
		mkdirSync(kept, { recursive: true });
		const files = recordingsIn(audioFolder);
		for (const id of files) keepRecording(path.join(audioFolder, id), path.join(kept, id));
		writeWhole(
			path.join(folder, name),
			JSON.stringify({ made: today.getTime(), fingerprint: current, ...contentsOf(db), files }),
		);
		prune();
		return backupName(today);
	};

	const timer = setInterval(
		() => run().catch(error => log.error(`Nightly backup failed: ${error.message}`)),
		60 * 60 * 1000,
	);
	return { run, stop: () => clearInterval(timer) };
};
