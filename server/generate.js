import { createHash } from 'crypto';
import { readFile, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';

import { requestMatch } from '@vanilla-bean/components/app';
import Log from '@vanilla-bean/log';

import { DRUM_VOICES } from '../client/engine/instruments';
import { NOTE_NAMES } from '../client/engine/music';

const log = new Log({ tag: 'generate' });

const SOUND_API = 'https://api.elevenlabs.io/v1/sound-generation';
const SOUND_MODEL = 'eleven_text_to_sound_v3';
const MUSIC_API = 'https://api.elevenlabs.io/v1/music';
const MUSIC_MODEL = 'music_v2_5';
const OUTPUT = 'mp3_44100_128';
const DESCRIPTION_LENGTH = 300;
const SOUND_SECONDS = [0.5, 10];
export const LOOP_SECONDS = [3, 60];
const SOUND_TIMEOUT_MS = 60_000;
const MUSIC_TIMEOUT_MS = 180_000;
// Kit hits asked of ElevenLabs at once; more than a few trips the lower plans' concurrency limit
const KIT_AT_ONCE = 3;
const KIT_HIT_SECONDS = 0.8;

const HIT_ASKS = {
	Kick: 'a deep kick drum hit',
	Snare: 'a snare drum hit',
	Clap: 'a hand clap',
	'Hi-hat': 'a short closed hi-hat tick',
	'Open hat': 'an open hi-hat',
	'Low tom': 'a low tom hit',
	'High tom': 'a high tom hit',
	Cowbell: 'a cowbell hit',
};

/** A kit's hits, one per drum pad, in the pads' order */
export const KIT_VOICES = DRUM_VOICES.map(name => ({ name, ask: HIT_ASKS[name] }));

export class GenerateError extends Error {
	constructor(message, status = 502) {
		super(message);
		this.status = status;
	}
}

/** What a made sound is filed under in the library, from exactly what was asked of ElevenLabs */
export const libraryKey = fingerprint =>
	`eleven:${createHash('sha256').update(fingerprint).digest('hex').slice(0, 24)}`;

const configHome = () => process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');

/** The API key: ELEVENLABS_API_KEY, else the file ~/.config/elevenlabs/key (under XDG_CONFIG_HOME when set) */
export const findApiKey = async ({ env = process.env, file = path.join(configHome(), 'elevenlabs', 'key') } = {}) =>
	env.ELEVENLABS_API_KEY?.trim() || (await readFile(file, 'utf8').catch(() => '')).trim() || null;

const described = text => {
	const said = String(text ?? '')
		.trim()
		.slice(0, DESCRIPTION_LENGTH);
	if (!said) throw new GenerateError('Say what it should sound like', 400);
	return said;
};

const tenths = number => Math.round(number * 10) / 10;

/** The prompt for one kit hit: the voice, in the style asked for, alone so it hits clean on a pad */
export const kitPrompt = (description, voice) =>
	`One single ${voice.ask}, in the style of ${description}. Dry, isolated, no background, no reverb tail.`;

/** The prompt for an instrument to play on keys: one held note, so its pitch can be measured and played up the scale */
export const notePrompt = description =>
	`One single sustained musical note played on ${description}. Steady pitch, isolated, no background.`;

// chromatic is left out: a song on every note has no key to put in the prompt
export const SCALE_WORDS = { major: 'major', minor: 'minor', pentatonic: 'major pentatonic', blues: 'blues' };

/** The prompt for a loop: the song's tempo and key, so it sits under the song (the model follows them roughly) */
export const loopPrompt = ({ description, bpm, key, scale }) => {
	const words = SCALE_WORDS[scale];
	const keyed = words ? ` in ${NOTE_NAMES[((key % 12) + 12) % 12]} ${words}` : '';
	return `${description}. Instrumental loop at ${Math.round(bpm)} BPM${keyed}, 4/4, steady tempo, seamless loop, no intro or ending.`;
};

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/**
 * `sounds` is the library store and `saveAudio(bytes)` keeps a recording, answering its id; `dropAudio(id)` takes one
 * back when the library refuses it. `readApiKey`, `fetcher` and `now` stand in for tests.
 */
export const generator = ({
	folder,
	budget,
	sounds,
	saveAudio,
	dropAudio = async () => {},
	readApiKey = findApiKey,
	fetcher = fetch,
	now = Date.now,
}) => {
	const spentFile = path.join(folder, 'generated.json');
	// The studio's own calendar day, so the budget comes back at its midnight
	const today = () => new Date(now()).toLocaleDateString('en-CA');
	let spent = null;
	let saving = Promise.resolve();
	// What is being made right now, by library key, so the same ask twice at once is made and paid for once
	const making = new Map();

	const load = async () => {
		const kept = await readFile(spentFile, 'utf8').catch(() => null);
		let read = null;
		try {
			read = kept ? JSON.parse(kept) : null;
		} catch {
			log.error(`${spentFile} couldn't be read; counting today's made sounds from zero`);
		}
		spent = typeof read?.seconds === 'number' && read.day ? read : { day: today(), seconds: 0 };
	};
	let loaded = null;

	// Today's count, once it's loaded: synchronous from here, so a check and the spend after it can't be split
	const spentNow = () => {
		if (spent.day !== today()) spent = { day: today(), seconds: 0 };
		return spent.seconds;
	};

	const left = async () => {
		await (loaded ??= load());
		return Math.max(0, tenths(budget - spentNow()));
	};

	const save = () => {
		const snapshot = JSON.stringify(spent);
		saving = saving
			.then(() => writeFile(spentFile, snapshot))
			.catch(error => log.error(`Today's made seconds weren't saved: ${error.message}`));
		return saving;
	};

	// Seconds are taken before ElevenLabs is asked and given back if nothing came of it, so asks at once can't all
	// pass the same check
	const reserve = async seconds => {
		await (loaded ??= load());
		const have = Math.max(0, tenths(budget - spentNow()));
		if (have < seconds)
			throw new GenerateError(
				`That needs ${seconds} seconds and ${have} of today's ${budget} are left; more come at midnight`,
				429,
			);
		spent.seconds = tenths(spent.seconds + seconds);
		save();
	};

	const giveBack = seconds => {
		spentNow();
		spent.seconds = tenths(Math.max(0, spent.seconds - seconds));
		save();
	};

	const askElevenLabs = async (apiKey, { url, body, timeout }) => {
		const response = await fetcher(url, {
			method: 'POST',
			headers: { 'xi-api-key': apiKey, 'content-type': 'application/json' },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(timeout),
		}).catch(error => {
			throw new GenerateError(`ElevenLabs couldn't be reached (${error.message})`);
		});
		if (!response.ok) {
			const detail = await response.text().catch(() => '');
			log.error(`ElevenLabs answered ${response.status}: ${detail.slice(0, 500)}`);
			if (response.status === 401) throw new GenerateError('ElevenLabs turned down the key', 502);
			if (response.status === 429) throw new GenerateError('ElevenLabs is out of quota or busy for now', 429);
			if (response.status === 400 || response.status === 422)
				throw new GenerateError("ElevenLabs couldn't make that from those words; try saying it another way", 502);
			throw new GenerateError(`ElevenLabs had a problem (${response.status}); try again in a bit`);
		}
		const type = response.headers.get('content-type') || '';
		if (type && !/^audio\/|octet-stream/.test(type)) {
			log.error(`ElevenLabs answered with ${type} instead of audio`);
			throw new GenerateError("ElevenLabs didn't send back a sound; try again in a bit");
		}
		return new Uint8Array(await response.arrayBuffer());
	};

	const takesOf = key => sounds.list().filter(sound => sound.key === key || sound.key?.startsWith(`${key}:`));

	// The first key no sound in the library holds: the plain one, else the next take number
	const freeKey = key => {
		const taken = new Set(takesOf(key).map(sound => sound.key));
		if (!taken.has(key)) return key;
		let take = 1;
		while (taken.has(`${key}:${take}`)) take++;
		return `${key}:${take}`;
	};

	const makeNew = async ({ name, seconds, ask, by }, key) => {
		const apiKey = await readApiKey();
		if (!apiKey) throw new GenerateError('No ElevenLabs key is set up on this studio', 404);
		await reserve(seconds);
		let audio;
		try {
			audio = await askElevenLabs(apiKey, ask);
		} catch (error) {
			giveBack(seconds);
			throw error;
		}
		const audioId = await saveAudio(audio);
		try {
			const sound = await sounds.create({ name, audioId, duration: seconds, by, recordedAt: now(), key });
			return { sound, cached: false };
		} catch (error) {
			await dropAudio(audioId).catch(() => {});
			throw error;
		}
	};

	/**
	 * One library sound for an ask, `fingerprint` being exactly what was asked: the one already made, else a new one.
	 * `again` makes another take of it.
	 */
	const make = async (wanted, { again = false } = {}) => {
		const base = libraryKey(wanted.fingerprint);
		const made = sounds.list().find(sound => sound.key === base);
		if (made && !again) return { sound: made, cached: true };
		const key = freeKey(base);
		if (making.has(key)) return making.get(key);
		const work = makeNew(wanted, key).finally(() => making.delete(key));
		making.set(key, work);
		return work;
	};

	const soundAsk = ({ text, seconds }) => ({
		url: `${SOUND_API}?output_format=${OUTPUT}`,
		body: { text, duration_seconds: seconds, model_id: SOUND_MODEL },
		timeout: SOUND_TIMEOUT_MS,
	});

	/** A sound from a description; `note` asks for one held note, to play on keys */
	const sound = async ({ description, seconds = 1.5, note = false, again } = {}) => {
		const said = described(description);
		const length = Number(seconds);
		if (!Number.isFinite(length) || length < SOUND_SECONDS[0] || length > SOUND_SECONDS[1])
			throw new GenerateError(`A sound is ${SOUND_SECONDS[0]} to ${SOUND_SECONDS[1]} seconds`, 400);
		const text = note ? notePrompt(said) : said;
		return make(
			{
				name: said,
				seconds: tenths(length),
				ask: soundAsk({ text, seconds: tenths(length) }),
				fingerprint: `${SOUND_MODEL}\n${tenths(length)}\n${text}`,
				by: 'ElevenLabs',
			},
			{ again },
		);
	};

	/** Eight drum hits in one style, one per drum pad in the pads' order, each its own library sound */
	const kit = async ({ description, again } = {}) => {
		const said = described(description);
		const seconds = KIT_HIT_SECONDS;
		const asks = KIT_VOICES.map(voice => {
			const text = kitPrompt(said, voice);
			return {
				name: `${said}: ${voice.name}`,
				seconds,
				ask: soundAsk({ text, seconds }),
				fingerprint: `${SOUND_MODEL}\n${seconds}\n${text}`,
				by: 'ElevenLabs',
			};
		});
		const toMake = again
			? asks.length
			: asks.filter(each => !sounds.list().some(sound => sound.key === libraryKey(each.fingerprint))).length;
		const needed = tenths(toMake * seconds);
		const have = await left();
		if (have < needed)
			throw new GenerateError(`A kit needs ${needed} seconds and ${have} of today's ${budget} are left`, 429);
		const hits = new Array(asks.length);
		let next = 0;
		const worker = async () => {
			while (next < asks.length) {
				const index = next++;
				hits[index] = await make(asks[index], { again });
			}
		};
		await Promise.all(Array.from({ length: KIT_AT_ONCE }, worker));
		return { sounds: hits.map(hit => hit.sound), cached: hits.every(hit => hit.cached) };
	};

	/** A loop composed to the song's tempo and key, `bars` long */
	const loop = async ({ description, bars = 4, bpm, key = 0, scale = 'major', again } = {}) => {
		const said = described(description);
		const tempo = Number(bpm);
		if (!Number.isFinite(tempo) || tempo < 40 || tempo > 240) throw new GenerateError('The tempo is 40 to 240', 400);
		const count = Math.max(1, Math.min(32, Math.round(Number(bars) || 4)));
		const length = tenths((count * 4 * 60) / tempo);
		if (length < LOOP_SECONDS[0] || length > LOOP_SECONDS[1])
			throw new GenerateError(
				`${plural(count, 'bar')} at ${Math.round(tempo)} BPM is ${length} seconds, and a loop is ${LOOP_SECONDS[0]} to ${LOOP_SECONDS[1]}`,
				400,
			);
		const prompt = loopPrompt({ description: said, bpm: tempo, key: Number(key) || 0, scale: String(scale) });
		return make(
			{
				name: `${said} (loop)`,
				seconds: length,
				ask: {
					url: `${MUSIC_API}?output_format=${OUTPUT}`,
					body: { prompt, music_length_ms: Math.round(length * 1000), force_instrumental: true, model_id: MUSIC_MODEL },
					timeout: MUSIC_TIMEOUT_MS,
				},
				fingerprint: `${MUSIC_MODEL}\n${length}\n${prompt}`,
				by: 'ElevenLabs',
			},
			{ again },
		);
	};

	const answer = async work => {
		try {
			return Response.json(await work());
		} catch (error) {
			if (error instanceof GenerateError) return Response.json({ error: error.message }, { status: error.status });
			throw error;
		}
	};

	const body = async request => request.json().catch(() => ({}));

	/** The routes: whether making is on and what's left today, and one each for a sound, a kit and a loop */
	const route = async request => {
		if (requestMatch('GET', '/api/generate', request))
			return Response.json({
				ready: budget > 0 && Boolean(await readApiKey()),
				left: await left(),
				budget,
				loopSeconds: LOOP_SECONDS,
			});
		if (requestMatch('POST', '/api/generate/sound', request)) return answer(async () => sound(await body(request)));
		if (requestMatch('POST', '/api/generate/kit', request)) return answer(async () => kit(await body(request)));
		if (requestMatch('POST', '/api/generate/loop', request)) return answer(async () => loop(await body(request)));
		return undefined;
	};

	return { sound, kit, loop, left, route };
};
