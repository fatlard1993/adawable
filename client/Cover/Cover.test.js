import { afterEach, describe, expect, test } from 'bun:test';

import coverEditor from './CoverEditor';
import { emptyCover, renderCover } from './render';

const recordingCanvas = () => {
	const calls = [];
	const context = new Proxy(
		{},
		{
			get: (target, key) => (key in target ? target[key] : (...args) => calls.push([key, ...args])),
			set: (target, key, value) => ((target[key] = value), calls.push([`set ${key}`, value]), true),
		},
	);
	return { canvas: { getContext: () => context }, calls };
};

afterEach(() => {
	document.body.innerHTML = '';
});

describe('covers', () => {
	test('draw the background, each stroke, then the stickers', () => {
		const { canvas, calls } = recordingCanvas();
		renderCover(
			canvas,
			{
				background: '#ffd6e7',
				lines: [
					{
						color: '#e8566c',
						width: 6,
						line: [
							{ x: 1, y: 2 },
							{ x: 3, y: 4 },
						],
					},
				],
				stickers: [{ emoji: '🦖', x: 50, y: 60, size: 40 }],
			},
			160,
		);
		const names = calls.map(([name]) => name);
		expect(calls).toContainEqual(['set fillStyle', '#ffd6e7']);
		expect(names.indexOf('fillRect')).toBeLessThan(names.indexOf('stroke'));
		expect(names.indexOf('stroke')).toBeLessThan(names.indexOf('fillText'));
		expect(calls).toContainEqual(['fillText', '🦖', 50, 60]);
	});

	test('stickers stamp where tapped, undo takes the last one back, and saving hands over the cover', async () => {
		HTMLCanvasElement.prototype.getContext = () => recordingCanvas().canvas.getContext();
		let saved;
		coverEditor({ cover: emptyCover(), onSave: cover => (saved = cover) });
		await new Promise(resolve => setTimeout(resolve, 30));
		const button = label =>
			[...document.querySelectorAll('dialog button')].find(
				each => each.textContent.trim() === label || each.getAttribute('aria-label') === label,
			);
		const board = document.querySelector('dialog .board');

		button('Sticker 🚀').click();
		board.dispatchEvent(new PointerEvent('pointerdown', { clientX: 40, clientY: 50, bubbles: true }));
		board.dispatchEvent(new PointerEvent('pointerdown', { clientX: 90, clientY: 90, bubbles: true }));
		button('Undo').click();
		button('Use this cover').click();
		await new Promise(resolve => setTimeout(resolve, 30));
		expect(saved.stickers).toEqual([{ emoji: '🚀', x: 40, y: 50, size: 56 }]);
	});
});
