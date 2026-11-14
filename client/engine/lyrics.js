const UNTIMED_GAP = 32;

/** Lyrics typed one line a line, keeping the timing of lines that are still in the same place */
export const parseLyrics = (text, previous = []) =>
	text
		.split('\n')
		.map(line => line.trim())
		.filter(Boolean)
		.map((line, index) => {
			const before = previous[index];
			return before && Number.isFinite(before.step) ? { text: line, step: before.step } : { text: line };
		});

export const lyricsText = lines => (lines || []).map(({ text }) => text).join('\n');

/**
 * Every line with when it starts and ends, in steps. A line not yet timed comes two bars after the one before it,
 * so new lyrics scroll along even before anyone taps them in.
 */
export const timedLines = (lines = [], endStep = 0) => {
	const timed = [];
	let last = -UNTIMED_GAP;
	for (const line of lines) {
		const step = Number.isFinite(line.step) ? line.step : last + UNTIMED_GAP;
		timed.push({ text: line.text, step });
		last = step;
	}
	timed.forEach((line, index) => (line.end = timed[index + 1]?.step ?? Math.max(line.step + UNTIMED_GAP, endStep)));
	return timed;
};

/** Which line is being sung at a step, and how far through it the singer is */
export const lyricAt = (timed, step) => {
	let index = -1;
	for (let at = 0; at < timed.length; at++) if (timed[at].step <= step) index = at;
	if (index < 0) return { index, progress: 0 };
	const line = timed[index];
	return { index, progress: Math.max(0, Math.min(1, (step - line.step) / (line.end - line.step || 1))) };
};
