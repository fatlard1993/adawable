import { describe, expect, test } from 'bun:test';

import { lastFullTake, loopTakes, median, placeTake, takeIndex } from './takes';

describe('loop takes', () => {
	test('a take per pass, each a loop further into the file', () => {
		const takes = loopTakes({ id: 'a', trim: 0.1, duration: 0.1 + 4 * 2 + 2.5, loopSeconds: 4 });
		expect(takes.map(({ trim }) => trim)).toEqual([0.1, 4.1, 8.1]);
		expect(takes.map(({ full }) => full)).toEqual([true, true, false]);
	});

	test('a last pass cut short is dropped', () => {
		expect(loopTakes({ id: 'a', trim: 0, duration: 4 + 1, loopSeconds: 4 })).toHaveLength(1);
	});

	test('a single short pass is still a take', () => {
		expect(loopTakes({ id: 'a', trim: 0, duration: 1, loopSeconds: 4 })).toEqual([{ id: 'a', trim: 0, full: false }]);
	});

	test('starts on the last whole pass', () => {
		expect(lastFullTake([{ full: true }, { full: true }, { full: false }])).toBe(1);
		expect(lastFullTake([{ full: false }])).toBe(0);
	});

	test('knows which take a clip is playing', () => {
		const takes = [
			{ id: 'a', trim: 0 },
			{ id: 'a', trim: 4 },
		];
		expect(takeIndex({ takes, audio: { id: 'a', trim: 4 } })).toBe(1);
		expect(takeIndex({ audio: { id: 'a', trim: 4 } })).toBe(-1);
	});
});

describe('takes from a phone', () => {
	test('land on the bar the singer came in at, lined up with the song', () => {
		expect(placeTake({ zeroOffset: -3.9, duration: 12, firstStep: 33, barSeconds: 2 })).toEqual({
			start: 2,
			trim: 0.10000000000000009,
			length: 6,
		});
	});

	test('a recording that started late moves to the next bar it covers', () => {
		const placed = placeTake({ zeroOffset: -5, duration: 10, firstStep: 32, barSeconds: 2 });
		expect(placed.start).toBe(3);
		expect(placed.trim).toBeCloseTo(1);
	});

	test('nonsense from a phone places nothing, and never loops', () => {
		expect(placeTake({ zeroOffset: -1e15, duration: 5, firstStep: 0, barSeconds: 2 })).toBeNull();
		expect(placeTake({ zeroOffset: -Infinity, duration: 5, firstStep: 0, barSeconds: 2 })).toBeNull();
		expect(placeTake({ zeroOffset: 0, duration: 5, barSeconds: 2 })).toBeNull();
	});

	test('the median shrugs off a stray late message', () => {
		expect(median([1.01, 1.02, 1.0, 1.4])).toBeCloseTo(1.015);
		expect(median([])).toBeNull();
	});
});
