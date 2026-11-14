import { STEPS_PER_BAR } from './music';
import { sectionColor, sectionSpans, splitClip, uid } from './song';

/** Splits every clip that crosses a bar, so whole sections can be lifted out cleanly */
const cutAt = (song, bar, barSeconds) => {
	for (const track of song.tracks) {
		for (const clip of [...track.clips])
			if (clip.start < bar && bar < clip.start + clip.length) splitClip(track, clip, bar, barSeconds);
	}
};

const clipsIn = (song, start, end) =>
	song.tracks.flatMap(track =>
		track.clips.filter(clip => clip.start >= start && clip.start + clip.length <= end).map(clip => ({ track, clip })),
	);

const linesIn = (song, start, end) =>
	(song.lyrics || []).filter(
		line => Number.isFinite(line.step) && line.step >= start * STEPS_PER_BAR && line.step < end * STEPS_PER_BAR,
	);

/** Every line point on every track, with the line it belongs to */
const linePoints = song =>
	song.tracks.flatMap(track =>
		Object.entries(track.automation || {}).flatMap(([key, points]) =>
			(points || []).map(point => ({ track, key, point })),
		),
	);

const pointsIn = (song, start, end) =>
	linePoints(song).filter(({ point }) => point.step >= start * STEPS_PER_BAR && point.step < end * STEPS_PER_BAR);

const sortLines = song =>
	song.tracks.forEach(track =>
		Object.values(track.automation || {}).forEach(points => points?.sort((a, b) => a.step - b.step)),
	);

const sortLyrics = song => {
	if (song.lyrics) song.lyrics.sort((a, b) => (a.step ?? Infinity) - (b.step ?? Infinity));
};

/** Moves everything from a bar on, clips, sections and lyrics, by some bars */
const shiftFrom = (song, bar, bars) => {
	song.tracks.forEach(track => track.clips.forEach(clip => clip.start >= bar && (clip.start += bars)));
	(song.sections || []).forEach(section => section.start >= bar && (section.start += bars));
	(song.lyrics || []).forEach(
		line => Number.isFinite(line.step) && line.step >= bar * STEPS_PER_BAR && (line.step += bars * STEPS_PER_BAR),
	);
	linePoints(song).forEach(({ point }) => point.step >= bar * STEPS_PER_BAR && (point.step += bars * STEPS_PER_BAR));
};

const spanOf = (song, id) => sectionSpans(song).find(section => section.id === id);

/** Plays a section twice: a copy of all its music, words and marker straight after it, the rest of the song moved on */
export const duplicateSection = (song, id, barSeconds) => {
	const span = spanOf(song, id);
	if (!span) return null;
	const length = span.end - span.start;
	cutAt(song, span.start, barSeconds);
	cutAt(song, span.end, barSeconds);
	const clips = clipsIn(song, span.start, span.end);
	const lines = linesIn(song, span.start, span.end);
	const points = pointsIn(song, span.start, span.end);
	shiftFrom(song, span.end, length);
	clips.forEach(({ track, clip }) =>
		track.clips.push({ ...structuredClone(clip), id: uid(), start: clip.start + length }),
	);
	lines.forEach(line => song.lyrics.push({ ...line, step: line.step + length * STEPS_PER_BAR }));
	points.forEach(({ track, key, point }) =>
		track.automation[key].push({ ...point, step: point.step + length * STEPS_PER_BAR }),
	);
	sortLyrics(song);
	sortLines(song);
	const copy = { id: uid(), start: span.end, name: span.name, color: span.color || sectionColor(span.name) };
	song.sections.push(copy);
	return copy;
};

/** Swaps a section with the one before (-1) or after (1), music and words together */
export const moveSection = (song, id, direction, barSeconds) => {
	const spans = sectionSpans(song);
	const index = spans.findIndex(section => section.id === id);
	const other = spans[index + direction];
	if (index < 0 || !other) return false;
	const [first, second] = direction < 0 ? [other, spans[index]] : [spans[index], other];
	if (first.end !== second.start) return false;
	[first.start, first.end, second.end].forEach(bar => cutAt(song, bar, barSeconds));

	const firstLength = first.end - first.start;
	const secondLength = second.end - second.start;
	const firstClips = clipsIn(song, first.start, first.end);
	const secondClips = clipsIn(song, second.start, second.end);
	const firstLines = linesIn(song, first.start, first.end);
	const secondLines = linesIn(song, second.start, second.end);
	const firstPoints = pointsIn(song, first.start, first.end);
	const secondPoints = pointsIn(song, second.start, second.end);
	firstClips.forEach(({ clip }) => (clip.start += secondLength));
	secondClips.forEach(({ clip }) => (clip.start -= firstLength));
	firstLines.forEach(line => (line.step += secondLength * STEPS_PER_BAR));
	secondLines.forEach(line => (line.step -= firstLength * STEPS_PER_BAR));
	firstPoints.forEach(({ point }) => (point.step += secondLength * STEPS_PER_BAR));
	secondPoints.forEach(({ point }) => (point.step -= firstLength * STEPS_PER_BAR));
	sortLyrics(song);
	sortLines(song);

	const firstMarker = song.sections.find(section => section.id === first.id);
	const secondMarker = song.sections.find(section => section.id === second.id);
	secondMarker.start = first.start;
	firstMarker.start = first.start + secondLength;
	return true;
};

/** Takes a section out of the song: its music, words and marker go, and what came after closes the gap */
export const deleteSection = (song, id, barSeconds) => {
	const span = spanOf(song, id);
	if (!span) return false;
	cutAt(song, span.start, barSeconds);
	cutAt(song, span.end, barSeconds);
	const doomed = new Set(clipsIn(song, span.start, span.end).map(({ clip }) => clip));
	song.tracks.forEach(track => (track.clips = track.clips.filter(clip => !doomed.has(clip))));
	const words = new Set(linesIn(song, span.start, span.end));
	if (song.lyrics) song.lyrics = song.lyrics.filter(line => !words.has(line));
	const gone = new Set(pointsIn(song, span.start, span.end).map(({ point }) => point));
	song.tracks.forEach(track =>
		Object.keys(track.automation || {}).forEach(
			key => (track.automation[key] = track.automation[key].filter(point => !gone.has(point))),
		),
	);
	song.sections = song.sections.filter(section => section.id !== id);
	shiftFrom(song, span.end, -(span.end - span.start));
	return true;
};
