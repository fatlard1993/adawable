// What the docs' screenshots show: made-up songs, covers and recordings. No one's own music, voices or addresses.
import { seeded } from '../client/engine/dice';
import { GUIDE_STEPS, guidedSong, readyStep, rollPart } from '../client/engine/guide';
import { barSeconds } from '../client/engine/music';
import { TRACK_COLORS, applyRolledSong, createClip, createSong, createTrack, songEnd } from '../client/engine/song';
import { encodeWav } from '../client/engine/wav';

import { demoSong } from './demoSong';

const SAMPLE_RATE = 44100;

/** The computer's address and passcode as the pictures have them: an address kept for documentation, which no one has */
export const MADE_UP = { address: '192.0.2.10', port: 8036, securePort: 8037, passcode: '123456' };

/** The day everything in the pictures was made, so retaking them doesn't change a date */
export const MADE_AT = Date.UTC(2026, 10, 21, 18);

const DAY = 24 * 60 * 60 * 1000;

const wav = (seconds, sampleAt) => {
	const data = Float32Array.from({ length: Math.round(seconds * SAMPLE_RATE) }, (_, index) =>
		sampleAt(index / SAMPLE_RATE),
	);

	return encodeWav({ numberOfChannels: 1, length: data.length, sampleRate: SAMPLE_RATE, getChannelData: () => data });
};

const wave = (hertz, seconds, harmonics = [1, 0.5, 0.35, 0.2, 0.1]) =>
	harmonics.reduce((sum, level, index) => sum + level * Math.sin(2 * Math.PI * hertz * (index + 1) * seconds), 0) /
	harmonics.reduce((sum, level) => sum + level, 0);

/** Something with a voice's shape, for a waveform to draw: words of uneven length, a breath after every fourth */
const sungWav = (seconds, seed) => {
	const random = seeded(seed);
	const words = [];

	for (let at = 0.15; at < seconds;) {
		const length = 0.18 + random() * 0.4;

		words.push({ at, length, level: 0.35 + random() * 0.6, hertz: 200 * 2 ** (Math.floor(random() * 8) / 12) });
		at += length + 0.05 + (words.length % 4 ? random() * 0.1 : 0.45);
	}

	return wav(seconds, time => {
		const word = words.findLast(each => each.at <= time);
		const into = word ? (time - word.at) / word.length : 1;

		if (into >= 1) return 0;

		return word.level * Math.min(1, into * 9) * (1 - into) ** 0.6 * wave(word.hertz, time);
	});
};

/** A guitar's A string, held: what the fake microphone hears, for the tuner to name */
export const stringWav = () => wav(4, time => 0.6 * wave(110, time, [1, 0.6, 0.3]));

const ringWav = (seconds, hertz) => wav(seconds, time => 0.7 * Math.exp(-3 * time) * wave(hertz, time));

/** The sound library: some recorded on phones, some as if made from words */
export const SOUNDS = [
	{ name: 'a goat sneezing', by: 'ElevenLabs', duration: 1.5, hertz: 330 },
	{ name: 'Biscuit barking', by: 'Maya', duration: 0.9, hertz: 180 },
	{ name: 'a warm cello', by: 'ElevenLabs', duration: 2, hertz: 131 },
	{ name: 'Rain barrel drum', by: 'Theo', duration: 1.4, hertz: 90 },
	{ name: 'Garden gate', by: 'Theo', duration: 2.2, hertz: 440 },
].map(({ hertz, ...sound }, index) => ({
	...sound,
	recordedAt: MADE_AT - index * DAY,
	wav: () => ringWav(sound.duration, hertz),
}));

/** What the field recorder's phone recorded, by whom */
export const FIELD_RECORDINGS = { by: 'Maya', names: ['Wooden spoon on a pot', 'Creaky swing'] };

const rolled = (seed, { bpm, key, colors, cover }) => {
	const song = applyRolledSong({ ...createSong(), key, scale: 'pentatonic' }, seeded(seed));

	song.bpm = bpm;
	song.tracks.forEach((track, index) => (track.color = TRACK_COLORS[colors[index]]));

	return { ...song, cover };
};

const stripe = (color, width, points) => ({ color, width, line: points.map(([x, y]) => ({ x, y })) });

const SPACE_COVER = {
	background: '#1b1b1b',
	lines: [
		stripe('#a779e9', 28, [
			[0, 270],
			[80, 235],
			[170, 262],
			[250, 230],
			[320, 252],
		]),
		stripe('#f5d547', 3, [
			[40, 120],
			[90, 70],
			[150, 95],
			[210, 45],
		]),
	],
	stickers: [
		{ emoji: '🐱', x: 170, y: 175, size: 120 },
		{ emoji: '🚀', x: 262, y: 82, size: 64 },
		{ emoji: '⭐', x: 42, y: 122, size: 34 },
		{ emoji: '⭐', x: 210, y: 45, size: 26 },
	],
};

const PIZZA_COVER = {
	background: '#ff8a5b',
	lines: [
		stripe('#ffffff', 14, [
			[20, 290],
			[110, 262],
			[205, 292],
			[300, 262],
		]),
	],
	stickers: [
		{ emoji: '🍕', x: 160, y: 150, size: 170 },
		{ emoji: '🎤', x: 58, y: 66, size: 56 },
		{ emoji: '🔥', x: 268, y: 64, size: 50 },
	],
};

const ARCADE_COVER = {
	background: '#22233a',
	lines: [
		stripe('#ec6fc0', 6, [
			[0, 230],
			[320, 230],
		]),
		stripe('#4fc7c9', 6, [
			[160, 230],
			[60, 320],
		]),
		stripe('#4fc7c9', 6, [
			[160, 230],
			[260, 320],
		]),
	],
	stickers: [
		{ emoji: '👾', x: 160, y: 130, size: 130 },
		{ emoji: '⭐', x: 56, y: 60, size: 34 },
		{ emoji: '⭐', x: 270, y: 84, size: 26 },
	],
};

const ALBUM_COVER = {
	background: '#d6ecff',
	lines: [
		stripe('#7bd96a', 28, [
			[0, 296],
			[110, 272],
			[220, 294],
			[320, 270],
		]),
		stripe('#ffffff', 28, [
			[30, 62],
			[72, 52],
			[112, 64],
		]),
	],
	stickers: [
		{ emoji: '🌈', x: 206, y: 100, size: 130 },
		{ emoji: '🦄', x: 142, y: 206, size: 140 },
		{ emoji: '⭐', x: 48, y: 150, size: 40 },
	],
};

/** Dino Stomp with a voice on it: a verse sung three times round a loop, and a chorus fading out */
export const sungSong = async saveRecording => {
	const { name, song } = demoSong();
	const bar = barSeconds(song.bpm);
	const verse = await saveRecording(sungWav(bar * 12, 7));
	const chorus = await saveRecording(sungWav(bar * 4, 11));
	const takes = [0, 1, 2].map(pass => ({ id: verse, trim: pass * 4 * bar }));

	song.tracks.push(
		createTrack({
			kind: 'audio',
			name: '🎤 Maya',
			color: TRACK_COLORS[4],
			clips: [
				createClip({ start: 2, length: 4, audio: { ...takes[1] }, takes, cutIn: 0.12, fadeOut: 0.6 }),
				createClip({ start: 6, length: 4, audio: { id: chorus, trim: 0 }, fadeOut: bar }),
			],
		}),
	);
	song.loop = { on: false, start: 2, end: 6 };
	song.tracks[3].automation = {
		volume: [
			{ step: 32, value: 0.35 },
			{ step: 80, value: 0.45 },
			{ step: 96, value: 0.95 },
			{ step: 144, value: 0.9 },
			{ step: 160, value: 0.5 },
			{ step: 208, value: 0.55 },
			{ step: 224, value: 1 },
			{ step: 280, value: 0.9 },
			{ step: songEnd(song) * 16, value: 0.05 },
		],
	};

	return { name, song, updated: MADE_AT };
};

/** An arcade-mode song at its first step: the beat rolled, the rest still to make */
export const arcadeSong = () => {
	const song = guidedSong('synthwave');
	const [beat] = GUIDE_STEPS;

	readyStep(song, beat).clip.notes = rollPart(song, beat, seeded(88));

	return { name: 'Neon Nights', song: { ...song, cover: ARCADE_COVER }, updated: MADE_AT - 3 * DAY };
};

export const OTHER_SONGS = [
	{
		name: 'Space Cats',
		song: rolled(41, { bpm: 96, key: 2, colors: [6, 5, 4, 7], cover: SPACE_COVER }),
		updated: MADE_AT - DAY,
	},
	{
		name: 'Pizza Party',
		song: rolled(12, { bpm: 124, key: 7, colors: [0, 1, 3, 2], cover: PIZZA_COVER }),
		updated: MADE_AT - 2 * DAY,
	},
];

export const ALBUM = { name: 'Our First Record', cover: ALBUM_COVER, updated: MADE_AT };
