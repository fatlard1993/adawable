import { describe, expect, test } from 'bun:test';

import { lyricAt, lyricsText, parseLyrics, timedLines } from './lyrics';

describe('lyrics', () => {
	test('a line a line, blank lines dropped, timing kept by position', () => {
		const lines = parseLyrics('Twinkle twinkle\n\n  little star  \nhow I wonder', [{ text: 'old', step: 16 }]);
		expect(lines).toEqual([{ text: 'Twinkle twinkle', step: 16 }, { text: 'little star' }, { text: 'how I wonder' }]);
		expect(lyricsText(lines)).toBe('Twinkle twinkle\nlittle star\nhow I wonder');
	});

	test('untimed lines follow two bars apart; each ends where the next begins', () => {
		const timed = timedLines([{ text: 'a', step: 16 }, { text: 'b' }, { text: 'c', step: 64 }], 128);
		expect(timed.map(({ step, end }) => [step, end])).toEqual([
			[16, 48],
			[48, 64],
			[64, 128],
		]);
		expect(timedLines([{ text: 'a' }])[0].step).toBe(0);
	});

	test('knows the line being sung and how far through it', () => {
		const timed = timedLines(
			[
				{ text: 'a', step: 16 },
				{ text: 'b', step: 48 },
			],
			80,
		);
		expect(lyricAt(timed, 0)).toEqual({ index: -1, progress: 0 });
		expect(lyricAt(timed, 32)).toEqual({ index: 0, progress: 0.5 });
		expect(lyricAt(timed, 80)).toEqual({ index: 1, progress: 1 });
	});
});
