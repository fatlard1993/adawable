import Graph from './Graph';
import { STEPS_PER_BAR, stepSeconds } from './music';
import { songEnd } from './song';

const SAMPLE_RATE = 44100;
const TAIL = 3;

/** The whole song, from the first bar to its last clip, rendered faster than real time */
export const renderSong = async (engine, song) => {
	const steps = songEnd(song) * STEPS_PER_BAR;
	const duration = stepSeconds(song.bpm);
	const context = new OfflineAudioContext(2, Math.ceil((steps * duration + TAIL) * SAMPLE_RATE), SAMPLE_RATE);
	const graph = new Graph(context);
	await graph.loadVoice();
	graph.sync(song);

	const offline = { ...song, loop: { ...song.loop, on: false } };
	if (song.fadeIn) graph.master.gain.setValueAtTime(0, 0);
	for (let step = 0; step < steps; step++) engine.schedule(context, graph, offline, step, step * duration, step === 0);

	return context.startRendering();
};
