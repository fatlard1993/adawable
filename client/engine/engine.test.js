import { describe, expect, test } from 'bun:test';

import { FakeAudioContext, FakeOfflineAudioContext } from '../testing/fakeAudio';
import Engine from './Engine';
import Graph from './Graph';
import History from './history';
import { DRUM_KITS, SYNTHS, playNote } from './instruments';
import { keyToPitch } from './keyboard';
import { inScale, noteName, scalePitches, STEPS_PER_BAR } from './music';
import { renderSong } from './render';
import { audioAt, nextStep, notesAt } from './schedule';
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

	test('audio starts at its clip, or partway in after a jump', () => {
		const clip = createClip({ start: 1, length: 2, audio: { id: 'x' } });
		const voice = createTrack({ kind: 'audio', clips: [clip] });
		const song = songWith([voice]);
		expect(audioAt(song, 16)).toEqual([{ track: voice, clip, offsetSteps: 0, steps: 32 }]);
		expect(audioAt(song, 20)).toEqual([]);
		expect(audioAt(song, 20, true)).toEqual([{ track: voice, clip, offsetSteps: 4, steps: 28 }]);
	});

	test('the loop wraps; the end stops', () => {
		const song = { ...songWith([]), loop: { on: true, start: 1, end: 2 } };
		expect(nextStep(song, 31, 8)).toEqual({ step: 16, jumped: true });
		expect(nextStep(song, 5, 8)).toEqual({ step: 6, jumped: false });
		song.loop.on = false;
		expect(nextStep(song, 8 * 16 - 1, 8)).toBeNull();
	});
});

describe('history', () => {
	test('undoes and redoes snapshots', () => {
		const history = new History();
		history.record({ n: 1 });
		const undone = history.undo({ n: 2 });
		expect(undone).toEqual({ n: 1 });
		expect(history.redo(undone)).toEqual({ n: 2 });
		expect(history.redo({ n: 2 })).toBeNull();
	});

	test('withdrawing a record that changed nothing gives redo back', () => {
		const history = new History();
		history.record({ n: 1 });
		history.undo({ n: 2 });
		history.record({ n: 1 });
		history.withdraw();
		expect(history.canRedo).toBe(true);
		expect(history.undoStack).toEqual([]);
	});

	test('a new change clears redo', () => {
		const history = new History();
		history.record({ n: 1 });
		history.undo({ n: 2 });
		history.record({ n: 3 });
		expect(history.canRedo).toBe(false);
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

	test('plays live, follows the loop, and stops', async () => {
		global.AudioContext = FakeAudioContext;
		const engine = new Engine();
		const song = { ...createSong(), loop: { on: true, start: 0, end: 2 } };
		engine.setSong(song);
		await engine.play(0);
		expect(engine.playing).toBe(true);

		const loopSeconds = 2 * 2.4;
		for (let time = 0; time < loopSeconds + 1; time += 0.05) {
			engine.context.currentTime = time;
			engine.tick();
		}
		const step = engine.currentStep();
		expect(step).toBeGreaterThan(0);
		expect(step).toBeLessThan(2 * 16);
		expect(engine.timeline.some(entry => entry.step === 0 && entry.time > 1)).toBe(true);
		expect(engine.currentPass()).toBe(1);

		engine.stop();
		expect(engine.playing).toBe(false);
		expect(engine.position).toBeCloseTo(step, 0);
	});
});

describe('count-in', () => {
	test('clicks a bar before the song starts, counting down', async () => {
		global.AudioContext = FakeAudioContext;
		const engine = new Engine();
		engine.setSong({ ...createSong(), bpm: 120 });
		await engine.play(16, { countIn: true });
		const beat = 0.5;

		const at = time => {
			engine.context.currentTime = time;
			engine.tick();
		};

		at(0.1);
		expect(engine.countingIn).toBe(true);
		expect(engine.countInBeat()).toBe(4);
		expect(engine.timeline).toHaveLength(0);
		expect(engine.currentStep()).toBe(16);

		at(0.06 + beat * 3 + 0.01);
		expect(engine.countInBeat()).toBe(1);

		at(0.06 + beat * 4 + 0.01);
		expect(engine.countingIn).toBe(false);
		expect(engine.countInBeat()).toBeNull();
		expect(engine.timeline[0]).toMatchObject({ step: 16, time: engine.startTime, pass: 0 });
		engine.stop();
	});

	test('without it, the song starts at once', async () => {
		global.AudioContext = FakeAudioContext;
		const engine = new Engine();
		engine.setSong(createSong());
		await engine.play(0);
		expect(engine.startTime).toBeCloseTo(0.06);
		expect(engine.countInBeat()).toBeNull();
		engine.stop();
	});

	test('a loop that reaches past the music keeps looping', async () => {
		global.AudioContext = FakeAudioContext;
		const engine = new Engine();
		engine.setSong({ ...createSong(), loop: { on: true, start: 0, end: 6 } });
		expect(engine.end).toBe(6);
	});

	test('stopping silences everything already queued, and says when it is only on the way to playing again', async () => {
		global.AudioContext = FakeAudioContext;
		const engine = new Engine();
		engine.setSong(createSong());
		const stops = [];
		engine.addEventListener('stop', event => stops.push(event.detail.restart));
		await engine.play(0);
		const bus = [...engine.buses.values()][0];
		const faded = [];
		bus.gain.setTargetAtTime = value => faded.push(value);
		await engine.play(0);
		expect(faded).toEqual([0]);
		engine.stop();
		expect(stops).toEqual([true, false]);
		expect(engine.buses.size).toBe(0);
	});
});

describe('latency', () => {
	class HintedContext extends FakeAudioContext {
		constructor({ latencyHint }) {
			super();
			this.latencyHint = latencyHint;
		}

		close() {
			this.closed = true;
		}
	}

	test('buffers roomily to play, tightly while recording or listening to a mic, and keeps playing across the swap', async () => {
		global.AudioContext = HintedContext;
		const engine = new Engine();
		const mic = createTrack({ kind: 'audio' });
		const song = { ...createSong(), loop: { on: true, start: 0, end: 2 } };
		song.tracks.push(mic);
		engine.setSong(song);
		const playing = engine.context;
		expect(playing.latencyHint).toBe('playback');

		await engine.play(0);
		playing.currentTime = 1;
		engine.tick();
		const step = engine.currentStep();

		await engine.setRecording(true);
		const recording = engine.context;
		expect(recording.latencyHint).toBe('balanced');
		expect(playing.closed).toBe(true);
		expect(engine.playing).toBe(true);
		expect(engine.position).toBe(Math.floor(step));

		await engine.setRecording(false);
		expect(engine.context.latencyHint).toBe('playback');
		expect(recording.closed).toBe(true);

		mic.armed = true;
		engine.routeInputs();
		expect(engine.context.latencyHint).toBe('balanced');
		mic.armed = false;
		mic.monitor = true;
		engine.routeInputs();
		expect(engine.context.latencyHint).toBe('balanced');
		engine.stop();
	});
});
