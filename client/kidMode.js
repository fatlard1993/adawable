import { Button, appendStyles, readStorage, writeStorage } from '@vanilla-bean/components';

const KEY = 'adawable.kidMode';

export const isKidMode = () => readStorage(KEY, false) === true;

const apply = on => {
	document.documentElement.classList.toggle('kid-mode', on);
	appendStyles(
		`
		html.kid-mode { font-size: 118%; }
		html.kid-mode button { min-height: 2.6em; min-width: 2.6em; }
		html.kid-mode .grown-up { display: none !important; }
	`,
		'adawable-kid-mode',
	);
};

apply(isKidMode());

/** Turns kid mode on or off in this browser; the page starts over so every part of it picks it up */
const setKidMode = async (on, beforeReload) => {
	writeStorage(KEY, on);
	apply(on);
	await beforeReload?.();
	window.location.reload();
};

/** The switch: one press turns kid mode on; leaving it takes a grown-up holding it down */
export const kidModeButton = ({ beforeReload } = {}) => {
	if (!isKidMode()) {
		return new Button({
			icon: 'child-reaching',
			variant: 'flat',
			'aria-label': 'Kid mode',
			tooltip: { textContent: 'Kid mode: big buttons, nothing to break', position: 'bottom' },
			onPointerPress: () => setKidMode(true, beforeReload),
		});
	}
	const button = new Button({
		icon: 'lock',
		variant: 'flat',
		textContent: 'Grown-ups: hold',
		tooltip: { textContent: 'Hold for two seconds to leave kid mode', position: 'bottom' },
	});
	let timer = null;
	const hold = () => {
		if (timer) return;
		timer = setTimeout(() => setKidMode(false, beforeReload), 2000);
	};
	const release = () => {
		clearTimeout(timer);
		timer = null;
	};
	button.elem.addEventListener('pointerdown', hold);
	button.elem.addEventListener(
		'keydown',
		event => (event.key === ' ' || event.key === 'Enter') && (event.preventDefault(), hold()),
	);
	['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur'].forEach(type =>
		button.elem.addEventListener(type, release),
	);
	button.addCleanup('hold', release);
	return button;
};
