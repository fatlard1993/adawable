import { rollSong } from './dice';
import { STEPS_PER_BAR } from './music';

export const uid = () => Math.random().toString(36).slice(2, 10);

export const TRACK_COLORS = ['#e8566c', '#f2a03d', '#f5d547', '#7bd96a', '#4fc7c9', '#5b8def', '#a779e9', '#ec6fc0'];

export const TRACK_KINDS = {
	drums: { label: 'Drums', icon: 'drum', instrument: 'punchy' },
	synth: { label: 'Synth', icon: 'music', instrument: 'keys' },
	audio: { label: 'Microphone', icon: 'microphone', instrument: null },
};

export const createTrack = ({ kind = 'synth', name, instrument, color, ...rest } = {}) => ({
	id: uid(),
	kind,
	name: name || TRACK_KINDS[kind].label,
	instrument: instrument ?? TRACK_KINDS[kind].instrument,
	color: color || TRACK_COLORS[Math.floor(Math.random() * TRACK_COLORS.length)],
	volume: 0.8,
	pan: 0,
	reverb: 0.15,
	delay: 0,
	mute: false,
	solo: false,
	clips: [],
	...rest,
});

export const createClip = ({ start = 0, length = 1, notes = [], ...rest } = {}) => ({
	id: uid(),
	start,
	length,
	notes,
	...rest,
});

const beat = (pitch, steps) => steps.map(step => ({ step, pitch, length: 1, velocity: 0.9 }));

export const createSong = () => ({
	bpm: 100,
	bars: 16,
	key: 0,
	scale: 'pentatonic',
	loop: { on: true, start: 0, end: 4 },
	metronome: false,
	countIn: false,
	loopRecord: 'stack',
	tracks: [
		createTrack({
			kind: 'drums',
			name: 'Drums',
			color: TRACK_COLORS[0],
			clips: [
				createClip({
					start: 0,
					length: 2,
					notes: [
						...beat(0, [0, 8, 16, 24, 26]),
						...beat(1, [4, 12, 20, 28]),
						...beat(3, [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30]),
					],
				}),
			],
		}),
		createTrack({ kind: 'synth', name: 'Bass', instrument: 'bass', color: TRACK_COLORS[5] }),
		createTrack({ kind: 'synth', name: 'Keys', instrument: 'keys', color: TRACK_COLORS[3] }),
	],
});

export const findTrack = (song, trackId) => song.tracks.find(track => track.id === trackId);

export const findClip = (song, clipId) => {
	for (const track of song.tracks) {
		const clip = track.clips.find(({ id }) => id === clipId);
		if (clip) return { track, clip };
	}
	return {};
};

export const clipAt = (track, bar) => track.clips.find(clip => bar >= clip.start && bar < clip.start + clip.length);

export const audible = (song, track) => !track.mute && (track.solo || !song.tracks.some(({ solo }) => solo));

/** Whether a clip could sit at start..start+length on the track without covering another */
export const fits = (track, start, length, ignoreId) =>
	start >= 0 &&
	track.clips.every(clip => clip.id === ignoreId || start + length <= clip.start || start >= clip.start + clip.length);

/** The bar where the song's last clip ends */
export const songEnd = song =>
	Math.max(0, ...song.tracks.flatMap(track => track.clips.map(clip => clip.start + clip.length)));

/** Drops notes past a clip's end, after it was shortened */
export const trimNotes = clip => {
	const steps = clip.length * STEPS_PER_BAR;
	clip.notes = clip.notes
		.filter(note => note.step < steps)
		.map(note => ({ ...note, length: Math.min(note.length, steps - note.step) }));
	return clip;
};

export const duplicateClip = (track, clip) => {
	let start = clip.start + clip.length;
	while (!fits(track, start, clip.length)) start++;
	const copy = createClip({ ...structuredClone(clip), id: undefined, start });
	copy.id = uid();
	track.clips.push(copy);
	return copy;
};

/** The note of this pitch sounding at a step of the clip, if any */
export const noteAt = (clip, step, pitch) =>
	clip.notes.find(note => note.pitch === pitch && step >= note.step && step < note.step + note.length);

const shiftAudio = (clip, seconds) => {
	if (!clip.audio) return;
	clip.audio = { ...clip.audio, trim: clip.audio.trim + seconds };
	if (clip.takes) clip.takes = clip.takes.map(take => ({ ...take, trim: take.trim + seconds }));
};

/** The earliest bar a recording clip can start at: its recording has no sound before that */
export const earliestStart = (clip, barSeconds) =>
	clip.audio
		? clip.start -
			Math.floor(Math.min(clip.audio.trim, ...(clip.takes || []).map(({ trim }) => trim)) / barSeconds + 1e-6)
		: 0;

/** Moves a clip's start, keeping what it holds where it was in the song: its end stays put */
export const trimStart = (clip, start, barSeconds) => {
	const bars = start - clip.start;
	if (!bars || start >= clip.start + clip.length || start < earliestStart(clip, barSeconds)) return false;
	const steps = bars * STEPS_PER_BAR;
	clip.start = start;
	clip.length -= bars;
	clip.notes = clip.notes
		.map(note => ({ ...note, step: note.step - steps }))
		.filter(note => note.step + note.length > 0)
		.map(note => (note.step < 0 ? { ...note, length: note.length + note.step, step: 0 } : note));
	shiftAudio(clip, bars * barSeconds);
	if (clip.audio) {
		const seconds = bars * barSeconds;
		if (clip.cutIn) clip.cutIn = Math.max(0, clip.cutIn - seconds);
		if (clip.cutOut !== undefined) clip.cutOut -= seconds;
	}
	if (clip.fadeIn && bars > 0) clip.fadeIn = 0;
	return true;
};

/** Cuts a clip in two at a bar inside it; the second half is a new clip on the same track */
export const splitClip = (track, clip, bar, barSeconds) => {
	if (bar <= clip.start || bar >= clip.start + clip.length) return null;
	const second = { ...structuredClone(clip), id: uid() };
	clip.length = bar - clip.start;
	trimNotes(clip);
	clip.fadeOut = 0;
	delete clip.crossOut;
	if (clip.cutOut !== undefined && clip.cutOut >= clip.length * barSeconds) delete clip.cutOut;
	trimStart(second, bar, barSeconds);
	second.fadeIn = 0;
	track.clips.push(second);
	return second;
};

/** Swaps a song's instrument tracks for a rolled song sketch; microphone tracks stay */
export const applyRolledSong = (song, random = Math.random) => {
	const rolled = rollSong({ key: song.key, scale: song.scale, random, createTrack, createClip });
	song.tracks = [...rolled.tracks, ...song.tracks.filter(track => track.kind === 'audio')];
	song.bpm = rolled.bpm;
	song.bars = Math.max(song.bars, rolled.bars);
	song.loop = { ...song.loop, on: false };
	song.sections = rolled.sections.map(({ start, name }) => ({ id: uid(), start, name, color: sectionColor(name) }));
	return song;
};

const SECTION_COLORS = {
	intro: '#4fc7c9',
	verse: '#5b8def',
	chorus: '#ec6fc0',
	bridge: '#f2a03d',
	outro: '#7bd96a',
	solo: '#f5d547',
};

export const sectionColor = name =>
	SECTION_COLORS[name.trim().toLowerCase()] ||
	TRACK_COLORS[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % TRACK_COLORS.length];

/** The song's sections in order, each running to the next one, the last to the end of the song */
export const sectionSpans = song => {
	const sorted = [...(song.sections || [])].sort((a, b) => a.start - b.start);
	const end = Math.max(songEnd(song), song.bars || 0);
	return sorted.map((section, index) => ({
		...section,
		end: sorted[index + 1]?.start ?? Math.max(end, section.start + 1),
	}));
};

export const sectionAt = (song, bar) =>
	sectionSpans(song).findLast(section => section.start <= bar && bar < section.end);

/** Starts a section at a bar, taking over one that already starts there */
export const addSection = (song, start, name) => {
	song.sections = (song.sections || []).filter(section => section.start !== start);
	const section = { id: uid(), start, name, color: sectionColor(name) };
	song.sections.push(section);
	return section;
};

/** The clip that starts right where this one ends, on the same track */
export const nextClip = (track, clip) => track.clips.find(other => other.start === clip.start + clip.length);

/**
 * Blends a clip into the one after it over some seconds. A recording keeps sounding past its end while it fades,
 * as the next fades in, so the two overlap with no dip; notes simply fade out as the next clip's fade in.
 */
export const crossfade = (track, clip, seconds) => {
	const next = nextClip(track, clip);
	if (!next) return false;
	if (clip.audio) {
		clip.crossOut = seconds;
		delete clip.cutOut;
		clip.fadeOut = 0;
	} else clip.fadeOut = seconds;
	next.fadeIn = seconds;
	return true;
};

export const clearFades = clip => {
	delete clip.fadeIn;
	delete clip.fadeOut;
	delete clip.crossOut;
};
