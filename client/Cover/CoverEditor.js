import { Button, Component, FormDialog, Whiteboard, styled } from '@vanilla-bean/components';

import { BACKGROUNDS, COVER_SIZE, INKS, STICKERS, emptyCover } from './render';

const Editor = styled(
	Component,
	({ space }) => `
		display: grid;
		gap: ${space.sm};
		justify-items: center;

		& .board {
			position: relative;
			width: ${COVER_SIZE}px;
			height: ${COVER_SIZE}px;
			border-radius: 10px;
			overflow: hidden;
			touch-action: none;
		}

		& .stickers {
			position: absolute;
			inset: 0;
			pointer-events: none;
		}

		& .sticker {
			position: absolute;
			transform: translate(-50%, -50%);
			line-height: 1;
		}

		& .row {
			display: flex;
			flex-wrap: wrap;
			gap: ${space.xs};
			justify-content: center;
			max-width: ${COVER_SIZE + 80}px;
		}

		& .dot {
			width: 30px;
			height: 30px;
			min-width: 0;
			padding: 0;
			border-radius: 50%;
			border: 2px solid rgb(255 255 255 / 0.3);
			background: var(--dot);
		}

		& .dot[aria-pressed='true'],
		& .dot[aria-pressed='true']:hover {
			background: var(--dot);
			border-color: white;
			transform: scale(1.15);
		}
	`,
);

const dot = (color, label, pressed, onPointerPress) => {
	const button = new Button({ addClass: 'dot', 'aria-label': label, pressed, onPointerPress });
	button.elem.style.setProperty('--dot', color);
	return button;
};

/** A cover to draw: crayons, a background, stickers to stamp, and undo for the last thing done */
export default function coverEditor({ cover: start, title, onSave }) {
	const cover = structuredClone(start || emptyCover());
	const done = [];
	let ink = INKS[0];
	let width = 6;
	let sticker = null;

	const stickerLayer = new Component({ addClass: 'stickers' });
	const showStickers = () =>
		(stickerLayer.options.content = cover.stickers.map(
			({ emoji, x, y, size }) =>
				new Component({
					addClass: 'sticker',
					textContent: emoji,
					style: { left: `${x}px`, top: `${y}px`, fontSize: `${size}px` },
				}),
		));

	const board = new Whiteboard({
		width: `${COVER_SIZE}px`,
		height: `${COVER_SIZE}px`,
		background: cover.background,
		color: ink,
		lineWidth: width,
		lines: cover.lines,
		drawThrottle: 0,
		onLine: ({ detail: { color, width: lineWidth, line } }) => {
			cover.lines.push({
				color,
				width: lineWidth,
				line: line.map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) })),
			});
			done.push('line');
		},
	});
	const boardBox = new Component({ addClass: 'board', append: [board, stickerLayer] });
	boardBox.elem.addEventListener(
		'pointerdown',
		event => {
			if (!sticker) return;
			event.stopPropagation();
			const rect = boardBox.elem.getBoundingClientRect();
			cover.stickers.push({
				emoji: sticker,
				x: Math.round(event.clientX - rect.left),
				y: Math.round(event.clientY - rect.top),
				size: 56,
			});
			done.push('sticker');
			showStickers();
		},
		true,
	);

	const inks = INKS.map(color =>
		dot(color, 'Crayon color', color === ink, () => {
			ink = color;
			sticker = null;
			board.options.color = color;
			board.options.readOnly = false;
			inks.forEach((each, index) => (each.options.pressed = INKS[index] === color));
			stickers.forEach(each => (each.options.pressed = false));
		}),
	);

	const SIZES = [
		[3, 'Thin'],
		[6, 'Medium'],
		[14, 'Thick'],
		[28, 'Huge'],
	];
	const sizes = SIZES.map(
		([size, label]) =>
			new Button({
				variant: 'chip',
				textContent: label,
				pressed: size === width,
				onPointerPress: () => {
					width = size;
					board.options.lineWidth = size;
					sizes.forEach((each, index) => (each.options.pressed = SIZES[index][0] === size));
				},
			}),
	);

	const backgrounds = BACKGROUNDS.map(color =>
		dot(color, 'Background color', color === cover.background, () => {
			cover.background = color;
			board.options.background = color;
			board.options.lines = cover.lines;
			backgrounds.forEach((each, index) => (each.options.pressed = BACKGROUNDS[index] === color));
		}),
	);

	const stickers = STICKERS.map(
		emoji =>
			new Button({
				variant: 'chip',
				textContent: emoji,
				'aria-label': `Sticker ${emoji}`,
				pressed: false,
				onPointerPress: () => {
					sticker = sticker === emoji ? null : emoji;
					board.options.readOnly = Boolean(sticker);
					stickers.forEach((each, index) => (each.options.pressed = STICKERS[index] === sticker));
				},
			}),
	);

	const undo = () => {
		const last = done.pop();
		if (last === 'line') {
			cover.lines.pop();
			board.options.lines = cover.lines;
		}
		if (last === 'sticker') {
			cover.stickers.pop();
			showStickers();
		}
		if (last?.cleared) {
			cover.lines = last.cleared.lines;
			cover.stickers = last.cleared.stickers;
			board.options.lines = cover.lines;
			showStickers();
		}
	};

	showStickers();

	return new FormDialog({
		header: title || 'Draw a cover',
		saveLabel: 'Use this cover',
		inputs: [],
		intro: new Editor({
			append: [
				boardBox,
				new Component({ addClass: 'row', append: inks }),
				new Component({ addClass: 'row', append: sizes }),
				new Component({ addClass: 'row', append: stickers }),
				new Component({ addClass: 'row', append: backgrounds }),
				new Component({
					addClass: 'row',
					append: [
						new Button({ icon: 'rotate-left', variant: 'flat', textContent: 'Undo', onPointerPress: undo }),
						new Button({
							icon: 'eraser',
							variant: 'flat',
							textContent: 'Start over',
							onPointerPress: () => {
								done.push({ cleared: { lines: cover.lines, stickers: cover.stickers } });
								cover.lines = [];
								cover.stickers = [];
								board.options.lines = [];
								showStickers();
							},
						}),
					],
				}),
			],
		}),
		onSave: () => onSave(cover),
	});
}
