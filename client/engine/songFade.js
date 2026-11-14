import { STEPS_PER_BAR } from './music';

/** How loud the whole song is at a step: rising through its fade in, falling through its fade out at the end */
export const songGain = (step, { fadeIn = 0, fadeOut = 0, endStep = 0, stepsPerBar = STEPS_PER_BAR }) => {
	let gain = 1;
	const inSteps = fadeIn * stepsPerBar;
	const outSteps = fadeOut * stepsPerBar;
	if (inSteps > 0 && step < inSteps) gain = Math.min(gain, step / inSteps);
	if (outSteps > 0 && endStep > 0 && step > endStep - outSteps)
		gain = Math.min(gain, Math.max(0, (endStep - step) / outSteps));
	return gain;
};
