import { describe, expect, test } from 'bun:test';

import { FakeAudioContext, FakeOfflineAudioContext } from '../testing/fakeAudio';
import Engine from './Engine';
import Graph from './Graph';
import { DRUM_KITS, SYNTHS, playNote } from './instruments';
import { keyToPitch } from './keyboard';
import { inScale, noteName, scalePitches, STEPS_PER_BAR } from './music';
import { renderSong } from './render';
import { nextStep, notesAt } from './schedule';
import { audible, clipAt, createClip, createSong, createTrack, duplicateClip, fits, songEnd, trimNotes } from './song';
import { encodeWav } from './wav';

const songWith = tracks => ({ ...createSong(), loop: { on: false, start: 0, end: 4 }, tracks });

describe('music', () => {
	test('names notes with their octave', () => {
		expect(noteName(60)).toBe('C4');
		expect(noteName(70)).toBe('A#4');
	});

	test('pentatonic in C leaves out F and B', () => {
		expect(inScale(65, 0, 'pentatonic')).toBe(false);
		expect(inScale(67, 0, 'pentatonic')).toBe(true);
		expect(scalePitches(0, 'pentatonic', 60, 72)).toEqual([72, 69, 67, 64, 62, 60]);
	});
});

describe('song', () => {
	test('a clip fits only where nothing else is', () => {
		const track = createTrack({ clips: [createClip({ start: 2, length: 2 })] });
		expect(fits(track, 0, 2)).toBe(true);
		expect(fits(track, 1, 2)).toBe(false);
		expect(fits(track, 4, 1)).toBe(true);
		expect(fits(track, 3, 1, track.clips[0].id)).toBe(true);
		expect(fits(track, -1, 1)).toBe(false);
	});

	test('duplicating puts the copy in the next open space', () => {
		const first = createClip({ start: 0, length: 1, notes: [{ step: 0, pitch: 60, length: 1 }] });
		const track = createTrack({ clips: [first, createClip({ start: 1, length: 1 })] });
		const copy = duplicateClip(track, first);
		expect(copy.start).toBe(2);
		expect(copy.id).not.toBe(first.id);
		copy.notes[0].pitch = 62;
		expect(first.notes[0].pitch).toBe(60);
	});

	test('shortening a clip drops and clips its notes', () => {
		const clip = createClip({
			length: 1,
			notes: [
				{ step: 14, pitch: 60, length: 8 },
				{ step: 20, pitch: 60, length: 1 },
			],
		});
		expect(trimNotes(clip).notes).toEqual([{ step: 14, pitch: 60, length: 2 }]);
	});

	test('solo silences the others; mute silences itself', () => {
		const a = createTrack();
		const b = createTrack({ solo: true });
		const song = songWith([a, b]);
		expect(audible(song, a)).toBe(false);
		expect(audible(song, b)).toBe(true);
		b.mute = true;
		expect(audible(song, b)).toBe(false);
	});

	test('the song ends at its last clip', () => {
		const song = songWith([createTrack({ clips: [createClip({ start: 3, length: 2 })] })]);
		expect(songEnd(song)).toBe(5);
		expect(clipAt(song.tracks[0], 4)).toBe(song.tracks[0].clips[0]);
		expect(clipAt(song.tracks[0], 5)).toBeUndefined();
	});

	test('a new song starts with a beat', () => {
		const song = createSong();
		expect(song.tracks[0].kind).toBe('drums');
		expect(song.tracks[0].clips[0].notes.length).toBeGreaterThan(0);
	});
});

describe('schedule', () => {
	const note = { step: 2, pitch: 60, length: 1 };
	const track = createTrack({ clips: [createClip({ start: 1, length: 1, notes: [note] })] });

	test('notes start at their clip offset', () => {
		const song = songWith([track]);
		expect(notesAt(song, STEPS_PER_BAR + 2)).toEqual([{ track, note, clip: track.clips[0] }]);
		expect(notesAt(song, 2)).toEqual([]);
	});

	test('muted tracks schedule nothing', () => {
		const song = songWith([{ ...track, mute: true }]);
		expect(notesAt(song, STEPS_PER_BAR + 2)).toEqual([]);
	});

	test('playing stops at the end', () => {
		expect(nextStep(songWith([]), 8 * 16 - 1, 8)).toBeNull();
	});
});

describe('keyboard', () => {
	const synth = { kind: 'synth', scale: 'pentatonic', root: 0, octave: 4 };

	test('the home row climbs the scale', () => {
		expect(['a', 's', 'd', 'f', 'g', 'h'].map(key => keyToPitch(key, synth))).toEqual([60, 62, 64, 67, 69, 72]);
	});

	test('the top row carries on an octave up', () => {
		expect(keyToPitch('q', synth)).toBe(72);
	});

	test('every note is a piano', () => {
		const piano = { ...synth, scale: 'chromatic' };
		expect(keyToPitch('a', piano)).toBe(60);
		expect(keyToPitch('w', piano)).toBe(61);
		expect(keyToPitch('k', piano)).toBe(72);
	});

	test('drums use the home row for the kit', () => {
		expect(keyToPitch('a', { kind: 'drums' })).toBe(0);
		expect(keyToPitch('k', { kind: 'drums' })).toBe(7);
		expect(keyToPitch('l', { kind: 'drums' })).toBeNull();
	});

	test('keys outside the map play nothing', () => {
		expect(keyToPitch('m', synth)).toBeNull();
	});
});

describe('sound', () => {
	test('every instrument plays and stops', () => {
		const context = new FakeAudioContext();
		const graph = new Graph(context);
		for (const instrument of Object.keys(SYNTHS))
			playNote(context, graph.master, { kind: 'synth', instrument }, 60, 0).stop(1);
		for (const instrument of Object.keys(DRUM_KITS))
			for (let voice = 0; voice < 8; voice++) playNote(context, graph.master, { kind: 'drums', instrument }, voice, 0);
		expect(context.created).toBeGreaterThan(50);
	});

	test('renders the whole song to a WAV', async () => {
		global.OfflineAudioContext = FakeOfflineAudioContext;
		const song = createSong();
		const rendered = await renderSong(new Engine(), song);
		expect(rendered.duration).toBeGreaterThan(2 * 2.4);
		const wav = encodeWav(rendered);
		expect(wav.size).toBe(44 + rendered.length * 4);
		expect(await wav.slice(0, 4).text()).toBe('RIFF');
	});
});
