import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { waitFor } from '../testing/helpers';

import KaraokeView from './KaraokeView';

beforeEach(() => {
	global.fetch = async () =>
		new Response(
			JSON.stringify({
				id: 's',
				name: 'Dino Stomp',
				song: {
					bpm: 120,
					tracks: [],
					lyrics: [
						{ text: 'Dino stomp', step: 0 },
						{ text: 'Roar', step: 16 },
					],
				},
			}),
			{
				status: 200,
				headers: { 'content-type': 'application/json' },
			},
		);
});

afterEach(() => {
	document.body.innerHTML = '';
});

describe('karaoke on another screen', () => {
	test('follows the studio, carrying the song forward between messages', async () => {
		const view = new KaraokeView({ id: 's', appendTo: document.body });
		await waitFor(() => view.screen);
		expect(view.screen.timed).toHaveLength(2);

		view.receive({ type: 'state', playing: true, step: 14, bpm: 120 });
		const halfStep = (60 / 120 / 4) * 1000 * 4;
		expect(view.step(view.anchor.at + halfStep)).toBeCloseTo(18);

		view.screen.update({ step: view.step(view.anchor.at + halfStep), playing: true });
		expect(view.screen.current.elem.textContent).toBe('Roar');

		view.receive({ type: 'state', playing: false, step: 3, bpm: 120 });
		expect(view.step(view.anchor.at + 5000)).toBe(3);

		const sent = [];
		view.socket = { send: message => sent.push(message), close() {} };
		view.receive({ type: 'state', playing: false, step: 0, bpm: 120 });
		view.syncRemote();
		expect(view.remoteBar.elem.classList.contains('away')).toBe(false);
		view.playButton.elem.click();
		view.recordButton.elem.click();
		view.receive({ type: 'state', playing: true, recording: true, step: 0, bpm: 120 });
		view.syncRemote();
		expect(view.playButton.elem.textContent).toContain('Stop');
		view.recordButton.elem.click();
		expect(sent).toEqual([
			{ type: 'command', action: 'play' },
			{ type: 'command', action: 'record' },
			{ type: 'command', action: 'stop' },
		]);

		view.receive({ type: 'song', bpm: 90, lyrics: [{ text: 'New words' }], endStep: 64 });
		view.screen.update({ step: 0, playing: false });
		expect(view.screen.current.elem.textContent).toBe('New words');
		view.destroy();
	});

	test('singing on the phone records while the studio plays, then sends the take', async () => {
		const view = new KaraokeView({ id: 's', appendTo: document.body });
		await waitFor(() => view.screen);
		const sent = [];
		view.socket = { send: message => sent.push(message), close() {} };
		const heard = [];
		view.mic = {
			recording: false,
			firstStep: null,
			start: async () => (view.mic.recording = true),
			hear: state => state.playing && (heard.push(state.step), (view.mic.firstStep ??= state.step)),
			stop: () => (
				(view.mic.recording = false),
				{
					buffer: {
						duration: 1,
						length: 8,
						numberOfChannels: 1,
						sampleRate: 8,
						getChannelData: () => new Float32Array(8),
					},
					zeroOffset: -0.5,
					firstStep: 16,
				}
			),
			close() {},
		};
		view.singer = 'Emma';
		global.fetch = async () => Response.json({ id: 'up' }, { status: 201 });

		await view.recordOnPhone();
		expect(sent).toEqual([{ type: 'command', action: 'phone-record' }]);
		view.receive({ type: 'state', playing: false, countInBeat: 4, step: 16, bpm: 120 });
		view.receive({ type: 'state', playing: true, countInBeat: null, step: 16, bpm: 120 });
		view.receive({ type: 'state', playing: true, countInBeat: null, step: 20, bpm: 120 });
		view.receive({ type: 'state', playing: false, countInBeat: null, step: 24, bpm: 120 });
		await new Promise(resolve => setTimeout(resolve, 20));
		expect(heard).toEqual([16, 20]);
		expect(sent.at(-1)).toEqual({
			type: 'phone-take',
			id: 'up',
			singer: 'Emma',
			zeroOffset: -0.5,
			duration: 1,
			firstStep: 16,
		});
		view.destroy();
	});

	test('a take whose upload fails again on Try again says so again', async () => {
		const view = new KaraokeView({ id: 's', appendTo: document.body });
		await waitFor(() => view.screen);
		global.fetch = async () => new Response('', { status: 507 });
		const take = {
			buffer: { duration: 1, length: 8, numberOfChannels: 1, sampleRate: 8, getChannelData: () => new Float32Array(8) },
			zeroOffset: 0,
			firstStep: 0,
		};
		const failures = () =>
			[...document.querySelectorAll('.notify-actions')]
				.map(actions => actions.parentElement)
				.filter(toast => /didn't reach the computer: .*507/.test(toast.textContent));
		await view.sendTake(take);
		const [first] = failures();
		[...first.querySelectorAll('button')].find(button => button.textContent === 'Try again').click();
		await waitFor(() => failures().some(toast => toast !== first));
		expect(failures().some(toast => toast !== first)).toBe(true);
		view.destroy();
	});

	test('what the studio says, which nothing here was pressed for, goes to the corner stack', async () => {
		const view = new KaraokeView({ id: 's', appendTo: document.body });
		await waitFor(() => view.screen);
		view.recordButton.elem.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		view.receive({ type: 'notice', text: 'Tap the computer once' });
		const toast = [...document.querySelectorAll('[popover]')].find(each =>
			each.textContent.includes('Tap the computer'),
		);
		// A toast placed beside a control carries it as its anchor
		expect(toast.hasAttribute('anchor')).toBe(false);
		view.destroy();
	});
});
