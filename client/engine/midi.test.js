import { describe, expect, test } from 'bun:test';

import { FakeAudioContext } from '../testing/fakeAudio';
import Engine from './Engine';
import { CLOCKS_PER_STEP, DRUM_NOTES, noteOn, noteToVoice, parseMessage, songPosition } from './midi';
import { createClip, createSong, createTrack } from './song';

describe('midi messages', () => {
	test('reads notes on any channel, and a note-on at zero as a note-off', () => {
		expect(parseMessage([0x90, 60, 127])).toEqual({ type: 'noteon', channel: 1, note: 60, velocity: 1 });
		expect(parseMessage([0x99, 36, 64])).toMatchObject({ type: 'noteon', channel: 10, note: 36 });
		expect(parseMessage([0x90, 60, 0])).toEqual({ type: 'noteoff', channel: 1, note: 60 });
		expect(parseMessage([0x81, 60, 0])).toEqual({ type: 'noteoff', channel: 2, note: 60 });
	});

	test('maps Circuit and General MIDI drums onto the kit', () => {
		expect(noteToVoice(60)).toBe(0);
		expect(noteToVoice(62)).toBe(1);
		expect(noteToVoice(36)).toBe(0);
		expect(noteToVoice(42)).toBe(3);
	});

	test('each kit voice goes out on a note that comes back as the same voice', () => {
		DRUM_NOTES.forEach((note, voice) => expect(noteToVoice(note)).toBe(voice));
	});

	test('writes notes and song position', () => {
		expect(noteOn(10, 36, 1)).toEqual([0x99, 36, 127]);
		expect(songPosition(130)).toEqual([0xf2, 2, 1]);
	});
});

describe('midi out', () => {
	const run = async song => {
		global.AudioContext = FakeAudioContext;
		const sent = [];
		const engine = new Engine();
		engine.setSong(song);
		engine.midiOut = { send: message => sent.push(message) };
		engine.clock = true;
		await engine.play(0);
		for (let time = 0; time < 1; time += 0.05) {
			engine.context.currentTime = time;
			engine.tick();
		}
		engine.stop();
		return sent;
	};

	test('clocks six pulses a step and starts and stops the gear', async () => {
		const sent = await run({ ...createSong(), tracks: [] });
		const clocks = sent.filter(([status]) => status === 0xf8).length;
		const steps = (1 + 0.12) / (60 / 100 / 4);
		expect(clocks).toBeGreaterThanOrEqual(Math.floor(steps) * CLOCKS_PER_STEP);
		expect(sent.some(([status]) => status === 0xfa)).toBe(true);
		expect(sent.at(-1)).toEqual([0xfc]);
	});

	test('a MIDI track sends its notes instead of playing them', async () => {
		const track = createTrack({
			kind: 'synth',
			instrument: 'midi',
			midiChannel: 2,
			clips: [createClip({ notes: [{ step: 0, pitch: 64, length: 2 }] })],
		});
		const sent = await run({ ...createSong(), tracks: [track] });
		expect(sent).toContainEqual([0x91, 64, 108]);
		expect(sent).toContainEqual([0x81, 64, 0]);
		expect(sent).toContainEqual([0xb1, 123, 0]);
	});
});
