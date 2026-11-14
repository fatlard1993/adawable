import { STEPS_PER_BAR } from './music';

/** Shorter than this share of a loop, a last pass is a stop, not a take */
const KEEP_SHARE = 0.5;

/**
 * Splits one recording made over a loop into a take per pass. The recording is continuous, so every take shares
 * its file and starts a loop's length further in.
 */
export const loopTakes = ({ id, trim, duration, loopSeconds }) => {
	const recorded = duration - trim;
	const takes = [];
	for (let pass = 0; pass * loopSeconds < recorded; pass++) {
		const heard = Math.min(loopSeconds, recorded - pass * loopSeconds);
		if (pass === 0 || heard >= loopSeconds * KEEP_SHARE)
			takes.push({ id, trim: trim + pass * loopSeconds, full: heard >= loopSeconds - 0.01 });
	}
	return takes;
};

export const lastFullTake = takes => {
	for (let index = takes.length - 1; index >= 0; index--) if (takes[index].full) return index;
	return takes.length - 1;
};

export const takeIndex = clip =>
	clip.takes
		? clip.takes.findIndex(take => take.id === clip.audio?.id && Math.abs(take.trim - clip.audio.trim) < 0.001)
		: -1;

/**
 * Where a take recorded on another device lands: `zeroOffset` is how far into the recording the song's first step
 * fell, so the clip starts on the bar the singer came in at and its trim lines the recording up with the song
 */
export const placeTake = ({ zeroOffset, duration, firstStep, barSeconds }) => {
	if (![zeroOffset, duration, firstStep, barSeconds].every(Number.isFinite) || barSeconds <= 0 || duration <= 0)
		return null;
	const sounding = Math.max(0, Math.floor(firstStep / STEPS_PER_BAR));
	const start = Math.max(sounding, Math.ceil(-zeroOffset / barSeconds - 1e-9));
	const trim = Math.max(0, zeroOffset + start * barSeconds);
	if (trim >= duration || start > sounding + 2) return null;
	return { start, trim, length: Math.max(1, Math.ceil((duration - trim) / barSeconds)) };
};

/** The middle value, steady against a few late messages */
export const median = values => {
	if (!values.length) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const middle = sorted.length >> 1;
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
