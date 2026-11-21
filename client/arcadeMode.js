import { Button, appendStyles, readStorage, writeStorage } from '@vanilla-bean/components';

const KEY = 'adawable.arcade';
const KID_MODE_KEY = 'adawable.kidMode';
const HOLD_MS = 2000;

/** Moves a browser left in kid mode, as arcade mode was called, into arcade mode, and forgets the old setting */
export const carryOverKidMode = () => {
	if (readStorage(KID_MODE_KEY, null) === null) return;
	if (readStorage(KEY, null) === null) writeStorage(KEY, readStorage(KID_MODE_KEY, false) === true);
	writeStorage(KID_MODE_KEY, undefined);
};

carryOverKidMode();

export const isArcade = () => readStorage(KEY, false) === true;

const apply = on => {
	document.documentElement.classList.toggle('arcade', on);
	appendStyles(
		`
		html.arcade { font-size: 118%; }
		html.arcade button { min-height: 2.6em; min-width: 2.6em; }
		html.arcade .full-studio { display: none !important; }
		.hold-to-leave {
			user-select: none;
			-webkit-user-select: none;
			-webkit-touch-callout: none;
			touch-action: none;
			background-image: linear-gradient(rgb(255 255 255 / 25%), rgb(255 255 255 / 25%));
			background-repeat: no-repeat;
			background-size: 0% 100%;
		}
		.hold-to-leave.holding { background-size: 100% 100%; transition: background-size ${HOLD_MS}ms linear; }
	`,
		'adawable-arcade',
	);
};

apply(isArcade());

/** Turns arcade mode on or off in this browser; the page starts over so every part of it picks it up */
const setArcade = async (on, beforeReload) => {
	writeStorage(KEY, on);
	apply(on);
	await beforeReload?.();
	window.location.reload();
};

/** The switch: one press turns arcade mode on; leaving it takes holding it down, so a passing tap never does */
export const arcadeButton = ({ beforeReload } = {}) => {
	if (!isArcade()) {
		return new Button({
			icon: 'gamepad',
			variant: 'flat',
			'aria-label': 'Arcade mode',
			tooltip: { textContent: 'Arcade mode: big buttons, guided songs, nothing deleted for good', position: 'bottom' },
			onPointerPress: () => setArcade(true, beforeReload),
		});
	}
	const button = new Button({
		icon: 'lock',
		variant: 'flat',
		addClass: 'hold-to-leave',
		textContent: 'Hold to leave',
		tooltip: { textContent: 'Hold for two seconds to leave arcade mode', position: 'bottom' },
	});
	let timer = null;
	const hold = () => {
		if (timer) return;
		button.elem.classList.add('holding');
		timer = setTimeout(() => setArcade(false, beforeReload), HOLD_MS);
	};
	const release = () => {
		clearTimeout(timer);
		timer = null;
		button.elem.classList.remove('holding');
	};
	button.elem.addEventListener('pointerdown', hold);
	button.elem.addEventListener(
		'keydown',
		event => (event.key === ' ' || event.key === 'Enter') && (event.preventDefault(), hold()),
	);
	['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur'].forEach(type =>
		button.elem.addEventListener(type, release),
	);
	// A held touch brings the browser's own menu, which would end the hold partway
	button.elem.addEventListener('contextmenu', event => event.preventDefault());
	button.addCleanup('hold', release);
	return button;
};
