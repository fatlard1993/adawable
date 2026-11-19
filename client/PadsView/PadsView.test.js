import { afterEach, describe, expect, test } from 'bun:test';

import PadsView, { padsFor } from './PadsView';

afterEach(() => {
	document.body.innerHTML = '';
});

const song = {
	type: 'song',
	key: 0,
	scale: 'pentatonic',
	tracks: [
		{ id: 'k', name: 'Keys', kind: 'synth', color: '#5b8def', pads: {} },
		{ id: 'd', name: 'Drums', kind: 'drums', color: '#e8566c', pads: { 1: 'Bark' } },
	],
};

describe('phone pads', () => {
	test('drums get the kit, with sound pads by name; synths get eight notes up the scale', () => {
		expect(
			padsFor(song.tracks[1])
				.map(({ label }) => label)
				.slice(0, 3),
		).toEqual(['Kick', 'Bark', 'Clap']);
		expect(padsFor(song.tracks[0], song).map(({ label }) => label)).toEqual([
			'C4',
			'D4',
			'E4',
			'G4',
			'A4',
			'C5',
			'D5',
			'E5',
		]);
	});

	test('starts on the drums, and a tap sends a press and a release', () => {
		const view = new PadsView({ id: 's', appendTo: document.body });
		const sent = [];
		view.socket = { send: message => sent.push(message), close() {} };
		view.receive(song);
		expect(view.trackId).toBe('d');
		const pad = document.querySelectorAll('.pad')[1];
		pad.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, bubbles: true }));
		pad.dispatchEvent(new PointerEvent('pointerup', { pointerId: 3, bubbles: true }));
		expect(sent.map(({ type, pitch, down, trackId }) => ({ type, pitch, down, trackId }))).toEqual([
			{ type: 'pad', pitch: 1, down: true, trackId: 'd' },
			{ type: 'pad', pitch: 1, down: false, trackId: 'd' },
		]);
		view.destroy();
	});

	test('a pad is a Button that plays while Space or Enter is held on it, ignoring the key repeating', () => {
		const view = new PadsView({ id: 's', appendTo: document.body });
		const sent = [];
		view.socket = { send: message => sent.push(message), close() {} };
		view.receive(song);
		const pad = document.querySelectorAll('.pad')[2];
		expect(pad.tagName).toBe('BUTTON');
		const key = (type, repeat = false) =>
			pad.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', repeat, bubbles: true, cancelable: true }));
		key('keydown');
		expect(pad.classList.contains('hit')).toBe(true);
		key('keydown', true);
		key('keyup');
		expect(pad.classList.contains('hit')).toBe(false);
		expect(sent.map(({ type, pitch, down }) => ({ type, pitch, down }))).toEqual([
			{ type: 'pad', pitch: 2, down: true },
			{ type: 'pad', pitch: 2, down: false },
		]);
		view.destroy();
	});
});
