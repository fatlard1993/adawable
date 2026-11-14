#!/usr/bin/env bun

import Argi from 'argi-cli';

import { demoSong } from './demoSong';

const { options } = new Argi({
	options: { port: { type: 'number', alias: 'p', defaultValue: 8036, description: 'Where the studio is running' } },
});

const response = await fetch(`http://localhost:${options.port}/api/songs`, {
	method: 'POST',
	headers: { 'content-type': 'application/json' },
	body: JSON.stringify(demoSong()),
}).catch(error => ({ ok: false, statusText: error.message }));

if (!response.ok) {
	console.error(`Couldn't add the demo song (is the studio running on port ${options.port}?): ${response.statusText}`);
	process.exit(1);
}

const { id } = await response.json();
console.log(`Added "Dino Stomp": http://localhost:${options.port}/#/songs/${id}`);
