#!/usr/bin/env bun

import { mkdir } from 'fs/promises';
import os from 'os';
import path from 'path';

import {
	createStore,
	crudRoutes,
	devConsole,
	handleExit,
	openDatabase,
	requestMatch,
	serve,
	serveApp,
} from '@vanilla-bean/components/app';
import Log from '@vanilla-bean/log';
import Argi from 'argi-cli';

import audioRoutes, { dropRecording, saveRecording } from './audio';
import { backupName, backupStream, listBackups, nightlyBackups, nightlyStream, restoreBackup } from './backup';
import { ensureCertificate } from './certificate';
import { generator } from './generate';
import { hostGuard } from './hosts';
import live, { lanAddresses } from './live';
import { loadPasscode, loadSecret, oneAddress, passcodeGate } from './passcode';

handleExit();

const { options } = new Argi({
	options: {
		data: {
			type: 'string',
			alias: 'd',
			defaultValue: path.join(os.homedir(), '.adawable'),
			description: 'Folder for songs and recordings',
		},
		port: { type: 'number', alias: 'p', defaultValue: 8036 },
		allowHost: { type: 'string', description: 'More names this machine answers to, comma separated (say studio.home)' },
		backupHour: {
			type: 'number',
			defaultValue: 3,
			description: 'The hour (0-23) of the nightly backup; -1 turns it off',
		},
		keepBackups: { type: 'number', defaultValue: 7, description: 'How many nightly backups to keep' },
		securePort: {
			type: 'number',
			defaultValue: 8037,
			description: 'The secure port phones open, so they can use their microphones; 0 turns it off',
		},
		generateSeconds: {
			type: 'number',
			defaultValue: 300,
			description:
				'Seconds of new sound ElevenLabs may make a day, 0 for none (the key from ELEVENLABS_API_KEY or ~/.config/elevenlabs/key)',
		},
		passcode: {
			type: 'string',
			description: 'The family passcode other devices give once (made up and kept in the data folder when not set)',
		},
	},
});

await mkdir(options.data, { recursive: true });

const db = await openDatabase({
	path: path.join(options.data, 'songs.json'),
	defaults: { songs: {}, albums: {}, sounds: {} },
});

const named = { type: 'string', required: true, validate: name => (name.trim() ? null : 'Give it a name') };

const fields = {
	songs: { name: named, song: { type: 'object', default: () => ({}) }, updated: { type: 'number' } },
	albums: {
		name: named,
		cover: { type: 'any', default: null },
		songIds: { type: 'stringArray' },
		updated: { type: 'number' },
	},
	sounds: {
		name: named,
		audioId: { type: 'string', required: true },
		duration: { type: 'number' },
		by: { type: 'string' },
		recordedAt: { type: 'number' },
		key: { type: 'string' },
	},
};

const albums = createStore({ db, collection: 'albums', fields: fields.albums });

const songs = createStore({
	db,
	collection: 'songs',
	versioned: true,
	fields: fields.songs,
	hooks: {
		afterDelete: async id => {
			for (const album of albums.list()) {
				if (album.songIds.includes(id))
					await albums.update({ id: album.id, update: { songIds: album.songIds.filter(songId => songId !== id) } });
			}
		},
	},
});

const albumRoutes = crudRoutes('/api/albums', albums, { list: true });

const sounds = createStore({
	db,
	collection: 'sounds',
	fields: fields.sounds,
	hooks: {
		beforeCreate: entry => {
			const twin = entry.key && sounds.list().find(sound => sound.key === entry.key);
			if (twin) throw Object.assign(new Error('Already here'), { status: 409, twin });
		},
	},
});

const soundRoutes = crudRoutes('/api/sounds', sounds, { list: true });

const songRoutes = crudRoutes('/api/songs', songs, { list: true });
const audioFolder = path.join(options.data, 'audio');
const recordings = audioRoutes(audioFolder);
const backupFolder = path.join(options.data, 'backups');
const generate = generator({
	folder: options.data,
	budget: Math.max(0, options.generateSeconds),
	sounds,
	saveAudio: bytes => saveRecording(audioFolder, bytes),
	dropAudio: id => dropRecording(audioFolder, id),
});

const download = (body, name) =>
	new Response(body, {
		headers: { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${name}"` },
	});

/** A backup of everything to download, a restore that only adds, and the nightly backups to fetch */
const backupRoutes = async request => {
	if (requestMatch('GET', '/api/backup', request)) return download(backupStream({ db, audioFolder }), backupName());
	if (requestMatch('POST', '/api/restore', request))
		return Response.json(await restoreBackup({ db, audioFolder, buffer: await request.arrayBuffer(), fields }));
	if (requestMatch('GET', '/api/backups', request)) return Response.json(listBackups(backupFolder));
	const nightly = requestMatch('GET', '/api/backups/:name', request);
	if (nightly) {
		const stream = nightlyStream(backupFolder, nightly.name);
		return stream ? download(stream, nightly.name) : Response.json({ error: 'Not found' }, { status: 404 });
	}
	return undefined;
};

if (options.backupHour >= 0) {
	const nightly = nightlyBackups({
		db,
		audioFolder,
		folder: backupFolder,
		hour: options.backupHour,
		keep: Math.max(1, options.keepBackups),
	});
	setTimeout(
		() => nightly.run().catch(error => new Log({ tag: 'backup' }).error(`Nightly backup failed: ${error.message}`)),
		30000,
	);
}

const screens = live({ port: options.port, securePort: options.securePort || null });

const knownHost = hostGuard({
	extra: (options.allowHost || '')
		.split(',')
		.map(name => name.trim())
		.filter(Boolean),
});

const passcode = loadPasscode(options.data, options.passcode);
const gate = passcodeGate({ passcode, secret: loadSecret(options.data), ownAddresses: lanAddresses });
const canonical = oneAddress({ port: options.port, securePort: options.securePort, ownAddresses: lanAddresses });

const app = {
	hostname: '0.0.0.0',
	maxRequestBodySize: 2 * 1024 * 1024 * 1024,
	websocket: screens.websocket,
	router: async (request, server) => {
		if (!knownHost(request)) return new Response('This studio only answers to its own name', { status: 421 });
		return (
			canonical(request, server) ??
			(await gate.route(request, server)) ??
			(await songRoutes(request)) ??
			(await albumRoutes(request)) ??
			(await generate.route(request)) ??
			(await soundRoutes(request)) ??
			(await recordings(request)) ??
			(await backupRoutes(request)) ??
			screens.route(request, server) ??
			serveApp(request)
		);
	},
};

await serve({ port: options.port, ...app });

if (options.securePort) {
	try {
		await serve({
			port: options.securePort,
			tls: ensureCertificate(path.join(options.data, 'certificate'), lanAddresses()),
			...app,
		});
	} catch (error) {
		new Log({ tag: 'https' }).error(`Phones can't use their microphones here: ${error.message}`);
	}
}

console.log(`Family passcode for other devices: ${passcode}`);

devConsole();
