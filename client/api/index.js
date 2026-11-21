import { crudResource } from '@vanilla-bean/components';

const songs = crudResource('/api/songs');
const albums = crudResource('/api/albums');
const sounds = crudResource('/api/sounds');

export const getSongs = options => songs.list({ cache: false, ...options });

export const getSong = (id, options) => songs.read(id, { cache: false, ...options });

export const createSong = options => songs.create(options);

export const updateSong = (id, options) => songs.update(id, { invalidates: [], ...options });

export const deleteSong = (id, options) => songs.delete(id, options);

export const uploadAudio = async blob => {
	const response = await fetch('/api/audio', { method: 'POST', body: blob });
	if (!response.ok) throw new Error(`The recording didn't save (${response.status})`);
	return (await response.json()).id;
};

/** The shape the server gives recording ids; anything else in a song didn't come from it */
export const isRecordingId = id => typeof id === 'string' && /^[a-z0-9]+$/.test(id);

export const downloadAudio = async id => {
	if (!isRecordingId(id)) throw new Error('A recording in this song has a broken name');
	const response = await fetch(`/api/audio/${id}`);
	if (!response.ok) throw new Error(`A recording is missing (${response.status})`);
	return response.arrayBuffer();
};

export const getAlbums = options => albums.list({ cache: false, ...options });

export const getAlbum = (id, options) => albums.read(id, { cache: false, ...options });

export const createAlbum = options => albums.create(options);

export const updateAlbum = (id, options) => albums.update(id, { invalidates: [], ...options });

export const deleteAlbum = (id, options) => albums.delete(id, options);

export const getSounds = options => sounds.list({ cache: false, ...options });

export const deleteSound = (id, options) => sounds.delete(id, options);

export const listBackups = async () => {
	const response = await fetch('/api/backups');
	if (!response.ok) throw new Error(`The studio said ${response.status}`);
	return response.json();
};

/** Restores a backup file; answers what it added and what was already here */
export const restoreBackup = async file => {
	const response = await fetch('/api/restore', { method: 'POST', body: file });
	const body = await response.json().catch(() => ({}));
	if (!response.ok) throw new Error(body.error || `The studio said ${response.status}`);
	return body;
};

const postJson = async (url, body) => {
	const response = await fetch(url, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body),
	});
	const answer = await response.json().catch(() => ({}));
	if (!response.ok) throw new Error(answer.error || `The studio said ${response.status}`);
	return answer;
};

/** Whether this studio can make sounds with ElevenLabs, and how many seconds are left today */
export const generateStatus = async () => {
	try {
		const response = await fetch('/api/generate');
		return response.ok ? await response.json() : { ready: false };
	} catch {
		return { ready: false };
	}
};

/** A sound made from a description, into the library: { sound, cached } */
export const generateSound = body => postJson('/api/generate/sound', body);

/** Eight drum hits in one style, in the drum pads' order: { sounds, cached } */
export const generateKit = body => postJson('/api/generate/kit', body);

/** A loop to the song's tempo and key: { sound, cached } */
export const generateLoop = body => postJson('/api/generate/loop', body);
