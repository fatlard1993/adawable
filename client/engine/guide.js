import { ROLE_FOR_PART, rollDrums, rollMelody } from './dice';
import { scalePitches } from './music';
import { createClip, createTrack, sectionColor, sectionSpans, TRACK_COLORS, trimNotes, uid } from './song';

/**
 * The kinds of song to pick from in arcade mode: each sets the speed, the mood and the instruments, and offers words to
 * make its kit and its sounds from. A song keeps the id it started from, so renaming one strands those songs' walks.
 */
export const SONG_TYPES = {
	dance: {
		label: 'Dance party',
		emoji: '🕺',
		bpm: 120,
		key: 0,
		scale: 'major',
		sounds: { drums: 'punchy', bass: 'wobble', chords: 'pad', melody: 'chip' },
		kitIdea: 'A sweaty nightclub',
		soundIdea: 'A shiny synth stab',
	},
	rock: {
		label: 'Rock band',
		emoji: '🎸',
		bpm: 110,
		key: 4,
		scale: 'blues',
		sounds: { drums: 'boom', bass: 'bass', chords: 'organ', melody: 'lead' },
		kitIdea: 'A garage band in a tin shed',
		soundIdea: 'A crunchy electric guitar',
	},
	hiphop: {
		label: 'Hip-hop',
		emoji: '🎧',
		bpm: 90,
		key: 2,
		scale: 'minor',
		sounds: { drums: 'boom', bass: 'bass', chords: 'keys', melody: 'pluck' },
		kitIdea: 'Dusty vinyl boom bap',
		soundIdea: 'A mellow jazz flute',
	},
	synthwave: {
		label: 'Synthwave',
		emoji: '🌆',
		bpm: 105,
		key: 9,
		scale: 'minor',
		sounds: { drums: 'punchy', bass: 'wobble', chords: 'pad', melody: 'lead' },
		kitIdea: 'An 80s arcade',
		soundIdea: 'A neon synth brass',
	},
	chill: {
		label: 'Chill',
		emoji: '☕',
		bpm: 80,
		key: 3,
		scale: 'major',
		sounds: { drums: 'tiny', bass: 'bass', chords: 'keys', melody: 'pluck' },
		kitIdea: 'Rain on a window',
		soundIdea: 'A soft electric piano',
	},
	spooky: {
		label: 'Spooky',
		emoji: '👻',
		bpm: 90,
		key: 9,
		scale: 'minor',
		sounds: { drums: 'boom', bass: 'wobble', chords: 'organ', melody: 'pluck' },
		kitIdea: 'A creaky haunted house',
		soundIdea: 'A ghostly theremin',
	},
	silly: {
		label: 'Silly song',
		emoji: '🤪',
		bpm: 135,
		key: 7,
		scale: 'pentatonic',
		sounds: { drums: 'tiny', bass: 'bass', chords: 'keys', melody: 'chip' },
		kitIdea: 'Rubber ducks and pots and pans',
		soundIdea: 'A kazoo',
	},
	lullaby: {
		label: 'Lullaby',
		emoji: '🌙',
		bpm: 75,
		key: 5,
		scale: 'pentatonic',
		sounds: { drums: 'tiny', bass: 'bass', chords: 'pad', melody: 'bell' },
		kitIdea: 'Wooden toys',
		soundIdea: 'A music box',
	},
};

export const GUIDE_SHAPE = [
	{ name: 'Intro', bars: 2 },
	{ name: 'Verse', bars: 4 },
	{ name: 'Chorus', bars: 4 },
	{ name: 'Verse', bars: 4 },
	{ name: 'Chorus', bars: 4 },
	{ name: 'Outro', bars: 2 },
];

const PARTS = [
	{ part: 'drums', kind: 'drums', name: 'Drums', color: TRACK_COLORS[0] },
	{ part: 'bass', kind: 'synth', name: 'Bass', color: TRACK_COLORS[5] },
	{ part: 'chords', kind: 'synth', name: 'Chords', color: TRACK_COLORS[3] },
	{ part: 'melody', kind: 'synth', name: 'Tune', color: TRACK_COLORS[6] },
];

/**
 * The walk through a song, one big part at a time. Each part is made over the first `home` section, then copied to
 * every section in `spread` when you move on.
 */
export const GUIDE_STEPS = [
	{
		id: 'drums',
		part: 'drums',
		emoji: '🥁',
		title: 'The beat',
		tell: 'Every song needs a beat. Roll one, tap the squares, or press Play along and bang on the pads.',
		home: 'Verse',
		spread: ['Verse', 'Chorus'],
	},
	{
		id: 'bass',
		part: 'bass',
		emoji: '🎸',
		title: 'The bass',
		tell: 'Now the low, deep notes that go with the beat.',
		home: 'Verse',
		spread: ['Verse', 'Chorus'],
	},
	{
		id: 'chords',
		part: 'chords',
		emoji: '🎹',
		title: 'The chords',
		tell: 'Big, long notes that fill up the song. They play all the way through.',
		home: 'Verse',
		spread: ['Intro', 'Verse', 'Chorus', 'Outro'],
	},
	{
		id: 'verse',
		part: 'melody',
		emoji: '🎵',
		title: 'The verse tune',
		tell: 'The tune for the verses: the part that tells the story.',
		home: 'Verse',
		spread: ['Verse'],
	},
	{
		id: 'chorus',
		part: 'melody',
		emoji: '🎶',
		title: 'The chorus tune',
		tell: 'The chorus is the big part everyone sings. Make it catchy!',
		home: 'Chorus',
		spread: ['Chorus'],
	},
	{
		id: 'sing',
		part: 'singing',
		emoji: '🎤',
		title: 'Sing it',
		tell: 'Sing or say anything over the whole song. You can skip this one.',
		home: null,
		spread: [],
	},
];

/** A new song ready for the walk: its sections marked and an empty track for each part */
export const guidedSong = typeId => {
	const type = SONG_TYPES[typeId] || SONG_TYPES.dance;
	let start = 0;
	const sections = GUIDE_SHAPE.map(({ name, bars }) => {
		const section = { id: uid(), start, name, color: sectionColor(name) };
		start += bars;
		return section;
	});
	const song = {
		bpm: type.bpm,
		bars: start,
		key: type.key,
		scale: type.scale,
		loop: { on: false, start: 0, end: 4 },
		metronome: false,
		countIn: true,
		loopRecord: 'stack',
		sections,
		tracks: PARTS.map(({ part, kind, name, color }) =>
			createTrack({ part, kind, name, color, instrument: type.sounds[part] }),
		),
		guide: { type: typeId in SONG_TYPES ? typeId : 'dance', step: 0 },
	};
	readyStep(song, GUIDE_STEPS[0]);
	return song;
};

export const guideStep = song => (song.guide ? GUIDE_STEPS[song.guide.step] || null : null);

export const partTrack = (song, part) => song.tracks.find(track => track.part === part);

/** Where a step is made: the first section with its home's name */
export const homeSpan = (song, step) =>
	(step.home && sectionSpans(song).find(section => section.name === step.home)) || null;

const overlaps = (clip, start, end) => clip.start < end && clip.start + clip.length > start;

/** The clip a step's part lives in: the one over its home section, even if it was dragged a little */
export const homeClip = (song, step) => {
	const span = homeSpan(song, step);
	const track = partTrack(song, step.part);
	if (!span || !track) return null;
	const here = track.clips.filter(clip => overlaps(clip, span.start, span.end));
	return here.find(clip => clip.start === span.start) || here[0] || null;
};

/** Whether the song is already set up to make a step's part, so setting it up again would change nothing */
export const stepReady = (song, step) => {
	const span = homeSpan(song, step);
	return Boolean(
		span && homeClip(song, step) && song.loop.on && song.loop.start === span.start && song.loop.end === span.end,
	);
};

/** Sets the song up to make a step's part: the loop over its home, and a clip there to fill */
export const readyStep = (song, step) => {
	const span = homeSpan(song, step);
	const track = partTrack(song, step.part);
	if (!span || !track) return {};
	song.loop = { on: true, start: span.start, end: span.end };
	let clip = homeClip(song, step);
	if (!clip) {
		clip = createClip({ start: span.start, length: span.end - span.start });
		track.clips.push(clip);
	}
	return { track, clip };
};

/** Fresh notes for a step's part, in the song's key and scale */
export const rollPart = (song, step, random = Math.random) => {
	const span = homeSpan(song, step);
	const bars = span ? span.end - span.start : 4;
	if (step.part === 'drums') return rollDrums(bars, random);
	return rollMelody({ bars, key: song.key, scale: song.scale, role: ROLE_FOR_PART[step.part], random });
};

/** What the part made over the home section is, to tell whether it changed since it was last copied */
export const partPrint = (song, step) => {
	const span = homeSpan(song, step);
	const clip = homeClip(song, step);
	return clip ? JSON.stringify([clip.start - span.start, clip.length, clip.notes]) : '';
};

/**
 * Copies the part made over the home section to every other section the step plays in, at the same place within
 * each, cut to fit. Answers false when there was nothing to copy.
 */
export const spreadPart = (song, step) => {
	const span = homeSpan(song, step);
	const track = partTrack(song, step.part);
	const made = homeClip(song, step);
	if (!made?.notes.length) return false;
	const offset = made.start - span.start;
	for (const target of sectionSpans(song)) {
		if (target.start === span.start || !step.spread.includes(target.name)) continue;
		track.clips = track.clips.filter(clip => clip === made || !overlaps(clip, target.start, target.end));
		const start = target.start + offset;
		const length = Math.min(made.length, target.end - start);
		if (length < 1 || overlaps(made, start, start + length)) continue;
		track.clips.push(trimNotes(createClip({ start, length, notes: structuredClone(made.notes) })));
	}
	return true;
};

/** Takes away a step's clip when nothing was put in it, so a skipped part leaves no silent block behind */
export const dropEmptyPart = (song, step) => {
	const track = partTrack(song, step.part);
	const clip = homeClip(song, step);
	if (track && clip && !clip.notes.length) track.clips = track.clips.filter(each => each !== clip);
};

/** Whether a step's part has anything in it yet: notes over its home, or a recording for the singing */
export const madeStep = (song, step) => {
	if (step.part === 'singing') return Boolean(partTrack(song, 'singing')?.clips.length);
	return Boolean(homeClip(song, step)?.notes.length);
};

/** The notes a part's pads play: the drum kit's eight voices, or eight notes of the scale where that part sits */
export const padPitches = (song, part) => {
	if (part === 'drums') return [0, 1, 2, 3, 4, 5, 6, 7];
	const low = { bass: 40, chords: 55 }[part] ?? 60;
	return scalePitches(song.key, song.scale, low, low + 24)
		.toReversed()
		.slice(0, 8);
};
