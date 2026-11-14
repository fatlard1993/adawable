/**
 * The gain of a recording clip over the part about to play, as points in seconds from when it starts: rising
 * through its fade in, falling through its fade out, picked up partway when playback starts inside the clip
 */
export const fadePoints = ({ offset, remaining, fadeIn = 0, fadeOut = 0 }) => {
	const total = offset + remaining;
	const times = new Set([0, remaining]);
	if (fadeIn > offset) times.add(fadeIn - offset);
	if (fadeOut > 0 && total - fadeOut > offset) times.add(total - fadeOut - offset);
	return [...times]
		.filter(at => at >= 0 && at <= remaining)
		.sort((a, b) => a - b)
		.map(at => ({ at, value: fadeAt(offset + at, total, fadeIn, fadeOut) }));
};

/**
 * What of a recording clip plays when playback reaches it `offset` seconds in: the clip's cut keeps only the sound
 * between cutIn and cutOut (seconds from the clip's start), and the fades shape that part
 */
export const audioWindow = ({ offset, clipSeconds, cutIn = 0, cutOut, fadeIn = 0, fadeOut = 0 }) => {
	const from = Math.max(0, cutIn);
	const to = Math.min(clipSeconds, cutOut ?? clipSeconds);
	const into = Math.max(offset, from);
	if (into >= to) return null;
	return {
		delay: into - offset,
		into,
		duration: to - into,
		points: fadePoints({ offset: into - from, remaining: to - into, fadeIn, fadeOut }),
	};
};

/** A clip's gain at a moment inside it, from its fade in and fade out, both in seconds */
export const fadeAt = (seconds, total, fadeIn = 0, fadeOut = 0) => {
	let gain = 1;
	if (fadeIn > 0 && seconds < fadeIn) gain = Math.min(gain, seconds / fadeIn);
	if (fadeOut > 0 && seconds > total - fadeOut) gain = Math.min(gain, (total - seconds) / fadeOut);
	return Math.max(0, Math.min(1, gain));
};
