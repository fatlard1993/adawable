import { STEPS_PER_BAR } from './music';
import { audible } from './song';

/** The notes that start at a song step, on tracks that can be heard */
export const notesAt = (song, step) => {
	const events = [];
	const bar = Math.floor(step / STEPS_PER_BAR);

	for (const track of song.tracks) {
		if (track.kind === 'audio' || !audible(song, track)) continue;
		for (const clip of track.clips) {
			if (bar < clip.start || bar >= clip.start + clip.length) continue;
			const local = step - clip.start * STEPS_PER_BAR;
			for (const note of clip.notes) if (note.step === local) events.push({ track, note, clip });
		}
	}

	return events;
};

/**
 * Audio clips to start at a step: those beginning there, and, when playback jumps in (a start or a loop),
 * those already under way, with how many steps in
 */
export const audioAt = (song, step, jumpedIn = false) => {
	const events = [];

	for (const track of song.tracks) {
		if (track.kind !== 'audio' || !audible(song, track)) continue;
		for (const clip of track.clips) {
			if (!clip.audio) continue;
			const first = clip.start * STEPS_PER_BAR;
			const last = (clip.start + clip.length) * STEPS_PER_BAR;
			if (step === first || (jumpedIn && step > first && step < last)) {
				events.push({ track, clip, offsetSteps: step - first, steps: last - step });
			}
		}
	}

	return events;
};

/** Whether the loop is on and spans at least a bar */
export const looping = loop => Boolean(loop?.on && loop.end > loop.start);

/** The step after this one: the loop's start at its end, or null when the song is over */
export const nextStep = (song, step, end) => {
	const next = step + 1;
	if (looping(song.loop) && next === song.loop.end * STEPS_PER_BAR) {
		return { step: song.loop.start * STEPS_PER_BAR, jumped: true };
	}
	if (next >= end * STEPS_PER_BAR) return null;
	return { step: next, jumped: false };
};
