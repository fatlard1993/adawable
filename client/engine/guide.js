import { rollDrums, rollMelody } from './dice';
import { createClip, createTrack, sectionColor, sectionSpans, TRACK_COLORS, trimNotes, uid } from './song';

/** The kinds of song a kid can pick to start from: each sets the speed, the mood and the instruments */
export const SONG_TYPES = {
	dance: {
		label: 'Dance party',
		emoji: '🕺',
		bpm: 120,
		key: 0,
		scale: 'major',
		sounds: { drums: 'punchy', bass: 'wobble', chords: 'pad', melody: 'chip' },
	},
	rock: {
		label: 'Rock band',
		emoji: '🎸',
		bpm: 110,
		key: 4,
		scale: 'blues',
		sounds: { drums: 'boom', bass: 'bass', chords: 'organ', melody: 'lead' },
	},
	lullaby: {
		label: 'Sleepy lullaby',
		emoji: '🌙',
		bpm: 75,
		key: 5,
		scale: 'pentatonic',
		sounds: { drums: 'tiny', bass: 'bass', chords: 'pad', melody: 'bell' },
	},
	spooky: {
		label: 'Spooky',
		emoji: '👻',
		bpm: 90,
		key: 9,
		scale: 'minor',
		sounds: { drums: 'boom', bass: 'wobble', chords: 'organ', melody: 'pluck' },
	},
	silly: {
		label: 'Silly song',
		emoji: '🤪',
		bpm: 135,
		key: 7,
		scale: 'pentatonic',
		sounds: { drums: 'tiny', bass: 'bass', chords: 'keys', melody: 'chip' },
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
 * every section in `spread` when the kid moves on.
 */
export const GUIDE_STEPS = [
	{
		id: 'drums',
		part: 'drums',
		emoji: '🥁',
		title: 'The beat',
		tell: 'Every song needs a beat. Roll one, or tap the squares to make your own.',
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

export const ROLE_OF_PART = { bass: 'bass', chords: 'chords', melody: 'melody' };

/** A new song ready for the walk: its sections marked and an empty track for each part */
export const guidedSong = typeId => {
	const type = SONG_TYPES[typeId] || SONG_TYPES.dance;
	let start = 0;
	const sections = GUIDE_SHAPE.map(({ name, bars }) => {
		const section = { id: uid(), start, name, color: sectionColor(name) };
		start += bars;
		return section;
	});
	return {
		bpm: type.bpm,
		bars: start,
		key: type.key,
		scale: type.scale,
		loop: { on: true, start: 2, end: 6 },
		metronome: false,
		countIn: true,
		loopRecord: 'replace',
		sections,
		tracks: PARTS.map(({ part, kind, name, color }) =>
			createTrack({ part, kind, name, color, instrument: type.sounds[part] }),
		),
		guide: { type: typeId in SONG_TYPES ? typeId : 'dance', step: 0 },
	};
};

export const guideStep = song => (song.guide ? GUIDE_STEPS[song.guide.step] || null : null);

export const partTrack = (song, part) => song.tracks.find(track => track.part === part);

/** Where a step is made: the first section with its home's name */
export const homeSpan = (song, step) => sectionSpans(song).find(section => section.name === step.home) || null;

/** Sets the song up to make a step's part: the loop over its home, and an empty clip there to fill */
export const readyStep = (song, step) => {
	const span = homeSpan(song, step);
	const track = partTrack(song, step.part);
	if (!span || !track) return {};
	song.loop = { on: true, start: span.start, end: span.end };
	let clip = track.clips.find(each => each.start === span.start);
	if (!clip) {
		track.clips = track.clips.filter(each => each.start + each.length <= span.start || each.start >= span.end);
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
	return rollMelody({ bars, key: song.key, scale: song.scale, role: ROLE_OF_PART[step.part], random });
};

/** Copies the part made over the home section to every other section the step plays in */
export const spreadPart = (song, step) => {
	const span = homeSpan(song, step);
	const track = partTrack(song, step.part);
	const made = span && track?.clips.find(clip => clip.start === span.start);
	if (!made) return false;
	for (const target of sectionSpans(song)) {
		if (target.start === span.start || !step.spread.includes(target.name)) continue;
		track.clips = track.clips.filter(clip => clip.start + clip.length <= target.start || clip.start >= target.end);
		const length = Math.min(made.length, target.end - target.start);
		track.clips.push(trimNotes(createClip({ start: target.start, length, notes: structuredClone(made.notes) })));
	}
	return true;
};

/** Whether a step's part has anything in it yet: notes over its home, or a recording for the singing */
export const madeStep = (song, step) => {
	if (step.part === 'singing') return Boolean(partTrack(song, 'singing')?.clips.length);
	return hasNotes(song, step);
};

export const hasNotes = (song, step) => {
	const span = homeSpan(song, step);
	const track = partTrack(song, step.part);
	const clip = span && track?.clips.find(each => each.start === span.start);
	return Boolean(clip?.notes.length);
};
