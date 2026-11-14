import { describe, expect, test } from 'bun:test';

import { FakeAudioContext } from '../testing/fakeAudio';
import { LINES, automationAt, drawnLines, writePoint } from './automation';
import Graph from './Graph';
import Engine from './Engine';
import { createClip, createSong, createTrack } from './song';

describe('automation', () => {
	const points = [
		{ step: 16, value: 0 },
		{ step: 48, value: 1 },
		{ step: 64, value: 0.5 },
	];

	test('follows the line between points, flat at either end', () => {
		expect(automationAt(points, 0)).toBe(0);
		expect(automationAt(points, 32)).toBe(0.5);
		expect(automationAt(points, 56)).toBe(0.75);
		expect(automationAt(points, 200)).toBe(0.5);
		expect(automationAt([], 10)).toBe(1);
	});

	test('playback moves the track volume along the line', async () => {
		global.AudioContext = FakeAudioContext;
		const engine = new Engine();
		const track = createTrack({
			volume: 1,
			automation: { volume: points },
			clips: [createClip({ start: 0, length: 4 })],
		});
		engine.setSong({ ...createSong(), loop: { on: false }, tracks: [track] });
		engine.context;
		const ramps = [];
		const gain = engine.graph.strip(track.id).volume.gain;
		gain.linearRampToValueAtTime = value => ramps.push(value);
		gain.setValueAtTime = value => ramps.push(value);
		await engine.play(32);
		engine.context.currentTime = 0.4;
		engine.tick();
		engine.stop();
		expect(ramps[0]).toBeCloseTo(0.25);
		expect(ramps[1]).toBeCloseTo(automationAt(points, 33) ** 2);
	});
});

describe('more lines', () => {
	test('pan, reverb and echo lines steer their own controls', () => {
		const track = createTrack({ volume: 1, pan: 0, reverb: 0.2, delay: 0 });
		expect(LINES.pan.value(track, 0)).toBe(-1);
		expect(LINES.pan.value(track, 1)).toBe(1);
		expect(LINES.pan.resting(track)).toBe(0.5);
		expect(LINES.reverb.resting(track)).toBe(0.2);
	});

	test('the mixer rests each control on its line where playback stopped', () => {
		const graph = new Graph(new FakeAudioContext());
		const values = {};
		const track = createTrack({
			pan: 0,
			automation: {
				pan: [
					{ step: 0, value: 0 },
					{ step: 32, value: 1 },
				],
				volume: [],
			},
		});
		graph.sync({ ...createSong(), tracks: [track] });
		graph.strip(track.id).pan.pan.setTargetAtTime = value => (values.pan = value);
		graph.positionStep = 16;
		graph.sync({ ...createSong(), tracks: [track] });
		expect(values.pan).toBe(0);
		expect(drawnLines(track).map(([key]) => key)).toEqual(['pan']);
	});
});

describe('recording a control', () => {
	test('a move replaces what the line held since the last write, and leaves the rest', () => {
		let points = [
			{ step: 0, value: 1 },
			{ step: 10, value: 0.2 },
			{ step: 20, value: 0.9 },
		];
		points = writePoint(points, { step: 8, value: 0.5 });
		points = writePoint(points, { step: 12, value: 0.6, since: 8 });
		expect(points).toEqual([
			{ step: 0, value: 1 },
			{ step: 8, value: 0.5 },
			{ step: 12, value: 0.6 },
			{ step: 20, value: 0.9 },
		]);
	});

	test('the volume line is the fader itself', () => {
		const track = createTrack({ volume: 0.8 });
		expect(LINES.volume.value(track, 0.5)).toBe(0.25);
		expect(LINES.volume.resting(track)).toBe(0.8);
	});
});

describe('after playback', () => {
	test('stopping puts each control back on its line where playback stopped', async () => {
		global.AudioContext = FakeAudioContext;
		const engine = new Engine();
		const track = createTrack({
			volume: 0.5,
			automation: {
				volume: [
					{ step: 0, value: 0.5 },
					{ step: 64, value: 1 },
				],
			},
			clips: [createClip({ start: 0, length: 4 })],
		});
		engine.setSong({ ...createSong(), loop: { on: false }, tracks: [track] });
		engine.context;
		const eased = [];
		const gain = engine.graph.strip(track.id).volume.gain;
		gain.setTargetAtTime = value => eased.push(value);
		gain.setValueAtTime = value => eased.push(value);
		engine.setSong(engine.song);
		await engine.play(0);
		engine.context.currentTime = 0.4;
		engine.tick();
		engine.stop();
		expect(eased.length).toBeGreaterThan(0);
		expect(eased.at(-1)).toBeCloseTo(automationAt(track.automation.volume, engine.position) ** 2, 3);
	});
});
