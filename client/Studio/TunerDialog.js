import {
	Button,
	Component,
	Dialog,
	Label,
	Notify,
	Select,
	readStorage,
	styled,
	writeStorage,
} from '@vanilla-bean/components';

import { TUNINGS, detectPitch, nearestNote, nearestString } from '../engine/effects';
import { frequency, noteName } from '../engine/music';
import { median } from '../engine/takes';

import { inputOptions } from './choices';

const Face = styled(
	Component,
	({ colors, fontSize, space }) => `
		display: grid;
		gap: ${space.md};
		min-width: min(460px, 86vw);

		& .controls {
			display: flex;
			gap: ${space.md};
			flex-wrap: wrap;
		}

		& .note {
			text-align: center;
			font-size: 5em;
			font-weight: bold;
			line-height: 1;
		}

		& .note.tuned {
			color: ${colors.green};
		}

		& .words {
			text-align: center;
			font-size: ${fontSize.lg};
			color: ${colors.muted};
			min-height: 1.5em;
		}

		& .scale {
			position: relative;
			height: 16px;
			border-radius: 8px;
			background: linear-gradient(90deg, ${colors.alpha(colors.red, 0.4)}, ${colors.alpha(colors.green, 0.6)} 45% 55%, ${colors.alpha(colors.red, 0.4)});
		}

		& .needle {
			position: absolute;
			top: -8px;
			width: 6px;
			height: 32px;
			margin-left: -3px;
			border-radius: 3px;
			background: ${colors.white};
			left: 50%;
			transition: left 0.08s;
		}

		& .strings {
			display: flex;
			justify-content: center;
			gap: ${space.xs};
			flex-wrap: wrap;
		}
	`,
);

/** A tuner on one of the interface's channels: the note, how far off, the string it's nearest, and tones to tune by ear */
export default async function tunerDialog(studio, { track } = {}) {
	try {
		await studio.openInput();
	} catch (error) {
		new Notify({ intent: 'danger', content: `The tuner needs the audio input: ${error.message}` });
		return;
	}
	const { engine } = studio;
	const context = engine.context;
	const channels = engine.input.channels;
	let channel = Math.min(track?.input?.channel ?? readStorage('adawable.tunerChannel', 0), channels - 1);
	let tuning = readStorage('adawable.tuning', 'guitar');
	if (!TUNINGS[tuning]) tuning = 'guitar';

	const analyser = context.createAnalyser();
	analyser.fftSize = 4096;
	const listen = () => {
		engine.input.splitter.disconnect(analyser);
		engine.input.splitter.connect(analyser, channel);
	};
	engine.input.splitter.connect(analyser, channel);

	const note = new Component({ addClass: 'note', textContent: '-' });
	const words = new Component({ addClass: 'words', textContent: 'Play a string' });
	const needle = new Component({ addClass: 'needle' });
	const strings = new Component({ addClass: 'strings' });
	let tone = null;

	const showStrings = (current = null) => {
		strings.options.content = TUNINGS[tuning].strings.map(
			pitch =>
				new Button({
					variant: 'chip',
					textContent: noteName(pitch),
					tooltip: `Hear ${noteName(pitch)}`,
					pressed: pitch === current,
					onPointerPress: () => {
						tone?.stop();
						const osc = context.createOscillator();
						const gain = context.createGain();
						osc.frequency.value = frequency(pitch);
						gain.gain.setValueAtTime(0.2, context.currentTime);
						gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 2);
						osc.connect(gain).connect(engine.graph.metronome);
						osc.start();
						osc.stop(context.currentTime + 2);
						tone = osc;
					},
				}),
		);
	};
	showStrings();

	const readings = [];
	let frame;
	let count = 0;
	let shownString = null;
	const read = () => {
		frame = requestAnimationFrame(read);
		if (count++ % 2) return;
		const data = new Float32Array(analyser.fftSize);
		analyser.getFloatTimeDomainData(data);
		const heard = detectPitch(data, context.sampleRate);
		if (!heard) {
			readings.length = 0;
			return;
		}
		readings.push(heard);
		if (readings.length > 5) readings.shift();
		const steady = median(readings);
		const target = nearestString(steady, TUNINGS[tuning].strings);
		const cents = target ? target.cents : nearestNote(steady).cents;
		const name = target ? noteName(target.string) : `${nearestNote(steady).name}${nearestNote(steady).octave}`;
		const tuned = Math.abs(cents) <= 5;
		note.options.textContent = name;
		note.elem.classList.toggle('tuned', tuned);
		let advice = cents > 0 ? `${cents} cents sharp: loosen a little` : `${-cents} cents flat: tighten a little`;
		if (tuned) advice = 'In tune!';
		if (Math.abs(cents) > 50) advice = cents > 0 ? 'Way sharp: loosen' : 'Way flat: tighten';
		words.options.textContent = advice;
		needle.elem.style.left = `${50 + Math.max(-50, Math.min(50, cents))}%`;
		if (target?.string !== shownString) {
			shownString = target?.string ?? null;
			showStrings(shownString);
		}
	};
	read();

	new Dialog({
		header: 'Tuner',
		size: 'fit',
		body: new Face({
			append: [
				new Component({
					addClass: 'controls',
					append: [
						new Label(
							'Listening to',
							new Select({
								options: inputOptions(channels).filter(({ value }) => !value.endsWith('s')),
								value: String(channel),
								onChange: ({ value }) => {
									channel = Number(value);
									writeStorage('adawable.tunerChannel', channel);
									listen();
								},
							}),
						),
						new Label(
							'Tuning',
							new Select({
								options: Object.entries(TUNINGS).map(([value, { label }]) => ({ value, label })),
								value: tuning,
								onChange: ({ value }) => {
									tuning = value;
									writeStorage('adawable.tuning', value);
									shownString = null;
									showStrings();
								},
							}),
						),
					],
				}),
				note,
				new Component({ addClass: 'scale', append: needle }),
				words,
				strings,
			],
		}),
		buttons: ['Close'],
		onButtonPress: ({ closeDialog }) => closeDialog(),
		onClose: () => {
			cancelAnimationFrame(frame);
			tone?.stop();
			analyser.disconnect();
			engine.input?.splitter.disconnect(analyser);
		},
	});
}
