/** A line's value at a step: straight between its points, flat before the first and after the last; full with no points */
export const automationAt = (points = [], step) => {
	if (!points.length) return 1;
	if (step <= points[0].step) return points[0].value;
	for (let index = 1; index < points.length; index++) {
		const after = points[index];
		if (step <= after.step) {
			const before = points[index - 1];
			const span = after.step - before.step || 1;
			return before.value + ((step - before.step) / span) * (after.value - before.value);
		}
	}
	return points.at(-1).value;
};

export const sortPoints = points => points.sort((a, b) => a.step - b.step);

/**
 * What a line can steer on a track: the mixer control it moves, what a point's 0 to 1 means there, and where an
 * empty line rests (from the track's own setting)
 */
export const LINES = {
	volume: {
		label: 'Volume',
		color: '#f5d547',
		control: strip => strip.volume.gain,
		value: (track, at) => at ** 2,
		resting: track => track.volume,
	},
	pan: {
		label: 'Left / right',
		color: '#4fc7c9',
		control: strip => strip.pan.pan,
		value: (track, at) => at * 2 - 1,
		resting: track => (track.pan + 1) / 2,
	},
	reverb: {
		label: 'Reverb',
		color: '#a779e9',
		control: strip => strip.reverb.gain,
		value: (track, at) => at,
		resting: track => track.reverb,
	},
	delay: {
		label: 'Echo',
		color: '#ec6fc0',
		control: strip => strip.delay.gain,
		value: (track, at) => at,
		resting: track => track.delay,
	},
};

/** Each line a track has drawn, with its points */
export const drawnLines = track =>
	Object.entries(track.automation || {}).filter(([key, points]) => LINES[key] && points?.length);

/**
 * Writes a control's move into its line at a step, the way a fader is recorded: the move replaces whatever the line
 * held between the last write and now, so a second pass overwrites where it touches and leaves the rest
 */
export const writePoint = (points = [], { step, value, since }) => {
	const kept = points.filter(
		point => point.step !== step && !(since !== undefined && since < step && point.step > since && point.step < step),
	);
	kept.push({ step, value: Math.round(value * 100) / 100 });
	return sortPoints(kept);
};
