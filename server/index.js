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
	serve,
	serveApp,
} from '@vanilla-bean/components/app';
import Argi from 'argi-cli';

import audioRoutes from './audio';
import { ensureCertificate } from './certificate';
import { hostGuard } from './hosts';
import live, { lanAddresses } from './live';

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
		securePort: {
			type: 'number',
			defaultValue: 8037,
			description: 'The secure port phones open, so they can use their microphones; 0 turns it off',
		},
	},
});

await mkdir(options.data, { recursive: true });

const db = await openDatabase({
	path: path.join(options.data, 'songs.json'),
	defaults: { songs: {}, albums: {}, sounds: {} },
});

const albums = createStore({
	db,
	collection: 'albums',
	fields: {
		name: { type: 'string', required: true, validate: name => (name.trim() ? null : 'Give it a name') },
		cover: { type: 'any', default: null },
		songIds: { type: 'stringArray' },
		updated: { type: 'number' },
	},
});

const songs = createStore({
	db,
	collection: 'songs',
	versioned: true,
	fields: {
		name: { type: 'string', required: true, validate: name => (name.trim() ? null : 'Give it a name') },
		song: { type: 'object', default: () => ({}) },
		updated: { type: 'number' },
	},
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
	fields: {
		name: { type: 'string', required: true, validate: name => (name.trim() ? null : 'Give it a name') },
		audioId: { type: 'string', required: true },
		duration: { type: 'number' },
		by: { type: 'string' },
		recordedAt: { type: 'number' },
		key: { type: 'string' },
	},
	hooks: {
		beforeCreate: entry => {
			const twin = entry.key && sounds.list().find(sound => sound.key === entry.key);
			if (twin) throw Object.assign(new Error('Already here'), { status: 409, twin });
		},
	},
});

const soundRoutes = crudRoutes('/api/sounds', sounds, { list: true });

const songRoutes = crudRoutes('/api/songs', songs, { list: true });
const recordings = audioRoutes(path.join(options.data, 'audio'));

const screens = live({ port: options.port, securePort: options.securePort || null });

const knownHost = hostGuard({
	extra: (options.allowHost || '')
		.split(',')
		.map(name => name.trim())
		.filter(Boolean),
});

const app = {
	maxRequestBodySize: 200 * 1024 * 1024,
	websocket: screens.websocket,
	router: async (request, server) => {
		if (!knownHost(request)) return new Response('This studio only answers to its own name', { status: 421 });
		return (
			(await songRoutes(request)) ??
			(await albumRoutes(request)) ??
			(await soundRoutes(request)) ??
			(await recordings(request)) ??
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
		console.error(`Phones can't use their microphones here: ${error.message}`);
	}
}

devConsole();
