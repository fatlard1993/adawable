import { describe, expect, test } from 'bun:test';
import { Button } from '@vanilla-bean/components';

import { heldByKeys } from './heldByKeys';

const key = (elem, type, key, repeat = false) =>
	elem.dispatchEvent(new KeyboardEvent(type, { key, repeat, bubbles: true, cancelable: true }));

describe('held by keys', () => {
	test('Space or Enter held down starts once, ignores its repeats, and ends as it comes up or focus leaves', () => {
		const button = new Button({ textContent: 'Kick', appendTo: document.body });
		const said = [];
		heldByKeys(
			button,
			() => said.push('start'),
			() => said.push('end'),
		);
		key(button.elem, 'keydown', ' ');
		key(button.elem, 'keydown', ' ', true);
		key(button.elem, 'keydown', 'Enter');
		key(button.elem, 'keyup', 'Enter');
		key(button.elem, 'keyup', ' ');
		expect(said).toEqual(['start', 'end']);

		key(button.elem, 'keydown', 'a');
		key(button.elem, 'keydown', 'Enter');
		button.elem.dispatchEvent(new FocusEvent('blur'));
		key(button.elem, 'keyup', 'Enter');
		expect(said).toEqual(['start', 'end', 'start', 'end']);
		button.destroy();
	});
});
