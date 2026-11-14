import { theme } from '@vanilla-bean/components';

export const ROW_HEIGHT = 76;
export const SECTION_HEIGHT = 20;
export const RULER_HEIGHT = 50;
export const HEADER_WIDTH = 248;

export const css = (color, alpha = 1) => theme.colors.alpha(color, alpha).toRgbString();

/** Sizes a canvas for the screen's pixel density and hands back its context, in CSS pixels */
export const fit = (canvas, width, height) => {
	const ratio = window.devicePixelRatio || 1;
	if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
		canvas.width = Math.round(width * ratio);
		canvas.height = Math.round(height * ratio);
		canvas.style.width = `${width}px`;
		canvas.style.height = `${height}px`;
	}
	const context = canvas.getContext('2d');
	context.setTransform(ratio, 0, 0, ratio, 0, 0);
	context.clearRect(0, 0, width, height);
	return context;
};

export const roundRect = (context, x, y, width, height, radius) => {
	context.beginPath();
	context.roundRect(x, y, width, height, radius);
};

export const pointer = (canvas, event) => {
	const rect = canvas.getBoundingClientRect();
	return { x: event.clientX - rect.left, y: event.clientY - rect.top };
};

const HOLD_MS = 550;
const WIGGLE = 8;

/**
 * A finger held still on an element opens its right-click menu, for tablets and phones that have no right click.
 * `onHold` runs first, to drop a drag the press began.
 */
export const holdForMenu = (element, onHold = () => {}) => {
	let timer = null;
	let start = null;
	const cancel = () => {
		clearTimeout(timer);
		timer = null;
	};
	element.addEventListener('pointerdown', event => {
		if (event.pointerType === 'mouse' || event.target.closest?.('select, input')) return;
		start = { x: event.clientX, y: event.clientY };
		cancel();
		timer = setTimeout(() => {
			timer = null;
			onHold();
			element.dispatchEvent(
				new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: start.x, clientY: start.y }),
			);
		}, HOLD_MS);
	});
	element.addEventListener('pointermove', event => {
		if (timer && Math.hypot(event.clientX - start.x, event.clientY - start.y) > WIGGLE) cancel();
	});
	['pointerup', 'pointercancel', 'pointerleave'].forEach(type => element.addEventListener(type, cancel));
};
