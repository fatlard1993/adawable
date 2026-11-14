import { describe, expect, test } from 'bun:test';

import { songGain } from './songFade';

describe('song fades', () => {
	const fades = { fadeIn: 2, fadeOut: 4, endStep: 16 * 20 };

	test('rises over the first bars, holds, then falls to nothing at the end', () => {
		expect(songGain(0, fades)).toBe(0);
		expect(songGain(16, fades)).toBe(0.5);
		expect(songGain(32, fades)).toBe(1);
		expect(songGain(16 * 18, fades)).toBe(0.5);
		expect(songGain(16 * 20, fades)).toBe(0);
	});

	test('no fades is full volume all the way', () => {
		expect(songGain(0, { endStep: 64 })).toBe(1);
		expect(songGain(63, { endStep: 64 })).toBe(1);
	});
});
