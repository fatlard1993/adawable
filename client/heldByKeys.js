const HOLD_KEYS = new Set([' ', 'Enter']);

/**
 * A control that acts while it's held answers Space or Enter held down the same way: the key going down starts it,
 * the key coming up (or focus leaving) ends it, and the key's repeats while held change nothing.
 * @param {object} component - The control, a Button
 * @param {Function} start - Called with the keydown that starts the hold
 * @param {Function} end - Called with the keyup or blur that ends it
 */
export const heldByKeys = (component, start, end) => {
	let held = null;
	component.elem.addEventListener('keydown', event => {
		if (!HOLD_KEYS.has(event.key)) return;
		event.preventDefault();
		if (event.repeat || held) return;
		held = event.key;
		start(event);
	});
	const release = event => {
		if (!held || (event.type === 'keyup' && event.key !== held)) return;
		if (event.type === 'keyup') event.preventDefault();
		held = null;
		end(event);
	};
	component.elem.addEventListener('keyup', release);
	component.elem.addEventListener('blur', release);
};
