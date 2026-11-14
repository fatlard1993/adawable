import { describe, expect, test } from 'bun:test';

import { qrModules } from './phone';

describe('QR codes', () => {
	test('a square code with the three finder corners', () => {
		const modules = qrModules('http://192.168.1.20:8036/#/songs/abc/karaoke');
		const size = modules.length;
		expect(modules.every(row => row.length === size)).toBe(true);
		expect(size).toBeGreaterThanOrEqual(21);
		for (const [row, column] of [
			[0, 0],
			[0, size - 7],
			[size - 7, 0],
		]) {
			expect(modules[row].slice(column, column + 7).every(Boolean)).toBe(true);
			expect(modules[row + 1][column + 1]).toBe(false);
			expect(modules[row + 3][column + 3]).toBe(true);
		}
	});
});
