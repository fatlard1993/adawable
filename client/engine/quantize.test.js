import { describe, expect, test } from 'bun:test';

import { quantizeNotes } from './quantize';

describe('quantize', () => {
	test('snaps each note to the nearest beat', () => {
		const notes = [
			{ step: 1, pitch: 60, length: 1 },
			{ step: 3, pitch: 62, length: 2 },
			{ step: 9, pitch: 64, length: 1 },
		];
		expect(quantizeNotes(notes, 4, 16).map(({ step }) => step)).toEqual([0, 4, 8]);
	});

	test('two hits landing together become one, the louder kept', () => {
		const notes = [
			{ step: 7, pitch: 0, length: 1, velocity: 0.5 },
			{ step: 8, pitch: 0, length: 1, velocity: 0.9 },
		];
		expect(quantizeNotes(notes, 2, 16)).toEqual([{ step: 8, pitch: 0, length: 1, velocity: 0.9 }]);
	});

	test('nothing snaps past the end of the clip, and lengths fit', () => {
		expect(quantizeNotes([{ step: 15, pitch: 60, length: 4 }], 4, 16)).toEqual([{ step: 12, pitch: 60, length: 4 }]);
		expect(quantizeNotes([{ step: 14, pitch: 60, length: 4 }], 2, 16)).toEqual([{ step: 14, pitch: 60, length: 2 }]);
	});
});
