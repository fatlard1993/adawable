import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, test } from 'bun:test';

import { DRUM_VOICES } from '../client/engine/instruments';
import { SCALES } from '../client/engine/music';

import { KIT_VOICES, SCALE_WORDS, findApiKey, generator, loopPrompt } from './generate';

const NOON = '2026-11-21T12:00:00';

/** A library like the real store: it refuses a second sound with the same key, and sounds can be removed */
const library = () => {
	const entries = [];
	return {
		entries,
		list: () => entries,
		create: async body => {
			if (body.key && entries.some(entry => entry.key === body.key))
				throw Object.assign(new Error('Already here'), { status: 409 });
			const entry = { id: `s${entries.length}-${Math.random()}`, ...body };
			entries.push(entry);
			return entry;
		},
		remove: id =>
			entries.splice(
				entries.findIndex(entry => entry.id === id),
				1,
			),
	};
};

const studio = ({ budget = 300, status = 200, type = 'audio/mpeg', apiKey = 'secret', folder, delay = 0 } = {}) => {
	const dataFolder = folder ?? mkdtempSync(path.join(os.tmpdir(), 'adawable-generate-'));
	const sounds = library();
	const asked = [];
	const saved = [];
	const dropped = [];
	let clock = new Date(NOON).getTime();
	const made = generator({
		folder: dataFolder,
		budget,
		sounds,
		saveAudio: async bytes => (saved.push(bytes), `a${saved.length}`),
		dropAudio: async id => dropped.push(id),
		readApiKey: async () => apiKey,
		now: () => clock,
		fetcher: async (url, init) => {
			asked.push({ url, headers: init.headers, body: JSON.parse(init.body) });
			if (delay) await Bun.sleep(delay);
			return new Response(status === 200 ? new Uint8Array([1, 2, 3]) : '{"detail":{"message":"nope"}}', {
				status,
				headers: { 'content-type': status === 200 ? type : 'application/json' },
			});
		},
	});
	return { made, folder: dataFolder, sounds, asked, saved, dropped, later: ms => (clock += ms) };
};

describe('making sounds with ElevenLabs', () => {
	test('a sound lands in the library, made once: asked again, the one already made comes back free', async () => {
		const { made, sounds, asked, saved } = studio();
		const first = await made.sound({ description: 'a goat sneezing', seconds: 2 });
		expect(first.cached).toBe(false);
		expect(first.sound).toMatchObject({ name: 'a goat sneezing', audioId: 'a1', duration: 2, by: 'ElevenLabs' });
		expect(asked[0].headers['xi-api-key']).toBe('secret');
		expect(asked[0].body).toEqual({
			text: 'a goat sneezing',
			duration_seconds: 2,
			model_id: 'eleven_text_to_sound_v3',
		});

		const second = await made.sound({ description: 'a goat sneezing', seconds: 2 });
		expect(second).toEqual({ sound: first.sound, cached: true });
		expect(asked).toHaveLength(1);
		expect(saved).toHaveLength(1);
		expect(await made.left()).toBe(298);

		const another = await made.sound({ description: 'a goat sneezing', seconds: 2, again: true });
		expect(another.cached).toBe(false);
		expect(another.sound.key).toBe(`${first.sound.key}:1`);
		expect(sounds.entries).toHaveLength(2);
	});

	test('takes taken out of the library leave their names free: asking again never pays for a sound it then refuses', async () => {
		const { made, sounds, asked } = studio();
		const first = await made.sound({ description: 'thunder' });
		const second = await made.sound({ description: 'thunder', again: true });
		const third = await made.sound({ description: 'thunder', again: true });
		expect(third.sound.key).toBe(`${first.sound.key}:2`);

		sounds.remove(second.sound.id);
		const refill = await made.sound({ description: 'thunder', again: true });
		expect(refill.sound.key).toBe(`${first.sound.key}:1`);

		sounds.remove(first.sound.id);
		const fresh = await made.sound({ description: 'thunder' });
		expect(fresh).toMatchObject({ cached: false, sound: { key: first.sound.key } });
		expect(asked).toHaveLength(5);
	});

	test('the same ask twice at once is made and paid for once', async () => {
		const { made, asked, saved } = studio({ delay: 20 });
		const [one, two] = await Promise.all([
			made.sound({ description: 'a door slam' }),
			made.sound({ description: 'a door slam' }),
		]);
		expect(one.sound).toBe(two.sound);
		expect(asked).toHaveLength(1);
		expect(saved).toHaveLength(1);
		expect(await made.left()).toBe(298.5);
	});

	test("asks at once can't spend past the day's budget between them", async () => {
		const { made, asked } = studio({ budget: 3, delay: 20 });
		const results = await Promise.allSettled(
			['rain', 'wind', 'hail'].map(description => made.sound({ description, seconds: 2 })),
		);
		expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
		expect(results.filter(result => result.reason?.status === 429)).toHaveLength(2);
		expect(asked).toHaveLength(1);
	});

	test('a note to play on keys is asked for as one steady note', async () => {
		const { made, asked } = studio();
		await made.sound({ description: 'a kazoo', note: true });
		expect(asked[0].body.text).toContain('sustained musical note played on a kazoo');
	});

	test("the day is held to its budget, kept across restarts, and starts over at the studio's own midnight", async () => {
		const { made, folder, later } = studio({ budget: 3 });
		await made.sound({ description: 'thunder', seconds: 2 });
		await expect(made.sound({ description: 'rain', seconds: 2 })).rejects.toMatchObject({ status: 429 });
		await Bun.sleep(5);
		expect(JSON.parse(readFileSync(path.join(folder, 'generated.json'), 'utf8')).seconds).toBe(2);

		const restarted = studio({ budget: 3, folder });
		expect(await restarted.made.left()).toBe(1);

		later(11 * 60 * 60 * 1000 + 59 * 60 * 1000);
		expect(await made.left()).toBe(1);
		later(2 * 60 * 1000);
		expect(await made.left()).toBe(3);
	});

	test("a damaged count file starts the day's count over rather than switching making off", async () => {
		const folder = mkdtempSync(path.join(os.tmpdir(), 'adawable-generate-'));
		writeFileSync(path.join(folder, 'generated.json'), '{ not json');
		const { made } = studio({ folder });
		expect(await made.left()).toBe(300);
		expect((await made.sound({ description: 'a bell' })).cached).toBe(false);
	});

	test('a kit is one hit per drum pad, in the pads order, one style, and a kit already made costs nothing', async () => {
		const { made, asked } = studio();
		const kit = await made.kit({ description: 'a robot junkyard' });
		expect(kit.sounds.map(sound => sound.name)).toEqual(DRUM_VOICES.map(voice => `a robot junkyard: ${voice}`));
		expect(asked).toHaveLength(8);
		expect(asked.every(each => each.body.text.includes('in the style of a robot junkyard'))).toBe(true);

		expect((await made.kit({ description: 'a robot junkyard' })).cached).toBe(true);
		expect(asked).toHaveLength(8);
	});

	test('every drum pad has a hit to ask for, and every scale but every-note has words for the loop prompt', () => {
		expect(KIT_VOICES.map(voice => voice.name)).toEqual(DRUM_VOICES);
		expect(KIT_VOICES.every(voice => voice.ask)).toBe(true);
		expect(Object.keys(SCALE_WORDS).sort()).toEqual(
			Object.keys(SCALES)
				.filter(scale => scale !== 'chromatic')
				.sort(),
		);
	});

	test("a kit too big for what's left of the day isn't started", async () => {
		const { made, asked } = studio({ budget: 4 });
		await expect(made.kit({ description: 'pots and pans' })).rejects.toMatchObject({ status: 429 });
		expect(asked).toHaveLength(0);
	});

	test("a loop is the song's bars long, at its tempo and in its key, and a loop too short to make says why", async () => {
		const { made, asked } = studio();
		const { sound } = await made.loop({ description: 'funky guitar', bars: 2, bpm: 120, key: 9, scale: 'minor' });
		expect(sound.duration).toBe(4);
		expect(asked[0].url).toContain('/v1/music?output_format=');
		expect(asked[0].body).toMatchObject({ music_length_ms: 4000, force_instrumental: true });
		expect(asked[0].body.prompt).toBe(loopPrompt({ description: 'funky guitar', bpm: 120, key: 9, scale: 'minor' }));
		expect(asked[0].body.prompt).toContain('120 BPM in A minor');
		expect(loopPrompt({ description: 'x', bpm: 90, key: 0, scale: 'chromatic' })).not.toContain(' in ');

		await expect(made.loop({ description: 'x', bars: 1, bpm: 120 })).rejects.toThrow(
			'1 bar at 120 BPM is 2 seconds, and a loop is 3 to 60',
		);
	});

	test('says plainly what went wrong, never handing on what ElevenLabs sent', async () => {
		await expect(studio().made.sound({ description: '  ' })).rejects.toMatchObject({ status: 400 });
		await expect(studio().made.sound({ description: 'x', seconds: 30 })).rejects.toMatchObject({ status: 400 });
		await expect(studio({ apiKey: null }).made.sound({ description: 'x' })).rejects.toMatchObject({ status: 404 });
		await expect(studio({ status: 401 }).made.sound({ description: 'x' })).rejects.toThrow('turned down the key');
		await expect(studio({ status: 429 }).made.sound({ description: 'x' })).rejects.toMatchObject({ status: 429 });
		const refused = await studio({ status: 422 })
			.made.sound({ description: 'x' })
			.catch(error => error);
		expect(refused.message).toBe("ElevenLabs couldn't make that from those words; try saying it another way");
		await expect(studio({ type: 'text/html' }).made.sound({ description: 'x' })).rejects.toThrow(
			"didn't send back a sound",
		);
	});

	test('nothing is spent or kept when ElevenLabs fails, and a sound the library refuses is taken back', async () => {
		const failing = studio({ status: 500 });
		await expect(failing.made.sound({ description: 'x' })).rejects.toThrow('ElevenLabs had a problem (500)');
		expect(failing.sounds.entries).toHaveLength(0);
		expect(failing.saved).toHaveLength(0);
		expect(await failing.made.left()).toBe(300);

		const refusing = studio();
		refusing.sounds.create = async () => {
			throw new Error('disk full');
		};
		await expect(refusing.made.sound({ description: 'x' })).rejects.toThrow('disk full');
		expect(refusing.dropped).toEqual(['a1']);
	});

	test('the routes answer whether making is on, and errors as JSON', async () => {
		const { made } = studio();
		const status = await made.route(new Request('http://x/api/generate'));
		expect(await status.json()).toEqual({ ready: true, left: 300, budget: 300, loopSeconds: [3, 60] });
		expect((await (await studio({ budget: 0 }).made.route(new Request('http://x/api/generate'))).json()).ready).toBe(
			false,
		);
		const bad = await made.route(
			new Request('http://x/api/generate/sound', { method: 'POST', body: JSON.stringify({ description: '' }) }),
		);
		expect(bad.status).toBe(400);
		expect((await bad.json()).error).toBe('Say what it should sound like');
		expect(await made.route(new Request('http://x/api/songs'))).toBeUndefined();
	});

	test('the API key comes from the environment, else the key file', async () => {
		const folder = mkdtempSync(path.join(os.tmpdir(), 'adawable-key-'));
		const file = path.join(folder, 'key');
		expect(await findApiKey({ env: { ELEVENLABS_API_KEY: ' env ' }, file })).toBe('env');
		expect(await findApiKey({ env: {}, file })).toBe(null);
		await Bun.write(file, 'shared\n');
		expect(await findApiKey({ env: {}, file })).toBe('shared');
	});
});
