import { Button, Component, Dialog, Input, Label, SectionLabel, Select, styled } from '@vanilla-bean/components';

import { AMP_PRESETS, NO_EFFECTS, effectsOf } from '../engine/effects';
import { midiChannel } from '../engine/Engine';
import { VOICES } from '../engine/voice';
import { DRUM_VOICES } from '../engine/instruments';
import { TRACK_COLORS } from '../engine/song';

import tunerDialog from './TunerDialog';
import { chooseInstrument, instrumentOptions, instrumentValue } from './choices';

const Fields = styled(
	Component,
	({ colors, fontSize, space }) => `
		display: grid;
		gap: ${space.md};

		& .note {
			font-size: ${fontSize.sm};
			color: ${colors.muted};
		}

		& .chips {
			display: flex;
			gap: ${space.xs};
			flex-wrap: wrap;
		}

		& .tuner {
			display: flex;
			align-items: center;
			gap: ${space.md};
		}

		& .tuner-note {
			font-size: 2.5em;
			font-weight: bold;
			min-width: 2.5em;
			text-align: center;
		}

		& .tuner-scale {
			position: relative;
			flex: 1;
			height: 10px;
			border-radius: 5px;
			background: ${colors.alpha(colors.white, 0.1)};
		}

		& .tuner-scale::after {
			content: '';
			position: absolute;
			left: 50%;
			top: -4px;
			bottom: -4px;
			width: 2px;
			background: ${colors.green};
		}

		& .tuner-needle {
			position: absolute;
			top: -6px;
			width: 6px;
			height: 22px;
			margin-left: -3px;
			border-radius: 3px;
			background: ${colors.white};
			left: 50%;
		}

		& .swatches {
			display: flex;
			gap: ${space.sm};
			flex-wrap: wrap;
		}
	`,
);

const Swatch = styled(
	Button,
	({ colors }) => `
		width: 32px;
		height: 32px;
		padding: 0;
		border-radius: 50%;
		border: 3px solid transparent;
		background: var(--swatch);

		&[aria-pressed='true'],
		&[aria-pressed='true']:hover {
			background: var(--swatch);
			border-color: ${colors.white};
		}
	`,
);

/** Live track settings: each change applies as it's made, and the whole visit is one undo */
export default function trackSettings(studio, track) {
	let recorded = false;
	const edit = (apply, structure = false) => {
		if (!recorded) studio.checkpoint();
		recorded = true;
		apply();
		studio.changed({ structure });
	};

	const slider = (label, key, { min = 0, max = 100, scale = 100 } = {}) =>
		new Label(
			label,
			new Input({
				type: 'range',
				min,
				max,
				value: Math.round(track[key] * scale),
				onInput: ({ value }) => {
					const setting = Number(value) / scale;
					const lineValue = key === 'pan' ? (setting + 1) / 2 : setting;
					if (!studio.writeLine(track, key, lineValue)) edit(() => (track[key] = setting));
				},
			}),
		);

	const swatches = TRACK_COLORS.map(color => {
		const swatch = new Swatch({
			'aria-label': 'Track color',
			pressed: color === track.color,
			onPointerPress: () => {
				edit(() => (track.color = color), true);
				swatches.forEach((each, index) => (each.options.pressed = TRACK_COLORS[index] === color));
			},
		});
		swatch.elem.style.setProperty('--swatch', color);
		return swatch;
	});

	const fields = [
		new Label(
			'Name',
			new Input({
				value: track.name,
				onInput: ({ value }) => value.trim() && edit(() => (track.name = value.trim()), true),
			}),
		),
		new Label('Color', new Component({ addClass: 'swatches', append: swatches })),
	];

	if (track.kind !== 'audio') {
		fields.push(
			new Label(
				'Instrument',
				new Select({
					options: instrumentOptions(track.kind, studio.sounds),
					value: instrumentValue(track),
					onChange: ({ value }) => chooseInstrument(studio, track, value),
				}),
			),
		);
	}

	if (track.kind !== 'audio') {
		fields.push(
			new Label(
				'MIDI channel (when the instrument is MIDI out)',
				new Input({
					type: 'number',
					min: 1,
					max: 16,
					value: midiChannel(track),
					onChange: ({ value }) =>
						edit(() => (track.midiChannel = Math.max(1, Math.min(16, Math.round(Number(value) || 1))))),
				}),
			),
		);
	}

	fields.push(
		slider('Volume', 'volume'),
		slider('Left / right', 'pan', { min: -100, max: 100 }),
		slider('Echo-y room (reverb)', 'reverb'),
		slider('Echo (delay)', 'delay'),
	);

	if (track.kind === 'drums' && studio.sounds?.length) fields.push(...padFields(studio, track));
	fields.push(...effectFields(track, edit));
	let tuner = null;
	if (track.kind === 'audio') {
		fields.push(...voiceFields(track, edit));
		tuner = makeTuner(studio, track);
		fields.push(tuner.field);
	}

	new Dialog({
		onClose: () => tuner?.stop(),
		header: `${track.name} settings`,
		size: 'fit',
		body: new Fields({ append: fields }),
		buttons: [
			{ textContent: 'Delete track', intent: 'danger', variant: 'flat' },
			{ textContent: 'Duplicate track', variant: 'flat' },
			'Close',
		],
		onButtonPress: ({ button, closeDialog }) => {
			if (button.textContent === 'Delete track') studio.deleteTrack(track.id);
			if (button.textContent === 'Duplicate track') studio.duplicateTrack(track.id);
			closeDialog();
		},
	});
}

const sameSettings = (a, b) => Object.keys(NO_EFFECTS).every(key => Math.abs((a[key] || 0) - (b[key] || 0)) < 0.001);

/** The amp: presets to start from, and the knobs they set */
const effectFields = (track, edit) => {
	const knobs = [
		['drive', 'Drive (crunch)', 0],
		['bass', 'Bass', -100],
		['mid', 'Middle', -100],
		['treble', 'Treble', -100],
		['chorus', 'Chorus (shimmer)', 0],
	].map(([key, label, min]) => {
		const input = new Input({
			type: 'range',
			min,
			max: 100,
			value: Math.round(effectsOf(track)[key] * 100),
			onInput: ({ value }) => {
				edit(() => (track.fx = { ...effectsOf(track), [key]: Number(value) / 100 }));
				showPreset();
			},
		});
		return { key, input, field: new Label(label, input) };
	});

	const presets = Object.entries(AMP_PRESETS).map(([id, { label, ...settings }]) => ({
		settings,
		button: new Button({
			variant: 'chip',
			textContent: label,
			pressed: false,
			onPointerPress: () => {
				edit(() => (track.fx = { ...settings }));
				knobs.forEach(({ key, input }) => (input.options.value = Math.round(settings[key] * 100)));
				showPreset();
			},
		}),
		id,
	}));

	const showPreset = () =>
		presets.forEach(({ settings, button }) => (button.options.pressed = sameSettings(settings, effectsOf(track))));
	showPreset();

	return [
		new SectionLabel({ textContent: 'Effects' }),
		new Component({ addClass: 'chips', append: presets.map(({ button }) => button) }),
		...knobs.map(({ field }) => field),
	];
};

/** What the voice turns into: tuned to the song's scale, sped up, slowed down, or a robot */
const voiceFields = (track, edit) => {
	const buttons = Object.entries(VOICES).map(
		([id, { label }]) =>
			new Button({
				variant: 'chip',
				textContent: label,
				pressed: (track.voice || 'off') === id,
				onPointerPress: () => {
					edit(() => (track.voice = id === 'off' ? undefined : id));
					buttons.forEach((button, index) => (button.options.pressed = Object.keys(VOICES)[index] === id));
				},
			}),
	);
	return [
		new SectionLabel({ textContent: 'Voice' }),
		new Component({ addClass: 'chips', append: buttons }),
		new Component({
			addClass: 'note',
			textContent:
				"Auto-tune snaps singing to the song's key and scale. Turn on the headphones on the track to hear it live.",
		}),
	];
};

/** The tuner, listening to this track's input channel */
const makeTuner = (studio, track) => ({
	field: new Button({
		textContent: 'Tune up',
		icon: 'guitar',
		size: 'small',
		variant: 'flat',
		onPointerPress: () => tunerDialog(studio, { track }),
	}),
	stop() {},
});

/** Each drum can play a field sound instead: the bark on the snare, the goat on the cowbell */
const padFields = (studio, track) => [
	new SectionLabel({ textContent: 'Drum pads' }),
	new Component({ addClass: 'note', textContent: 'Swap any drum for a sound from the field recorder.' }),
	...DRUM_VOICES.map(
		(voice, index) =>
			new Label(
				voice,
				new Select({
					options: [
						{ value: '', label: `Built-in ${voice.toLowerCase()}` },
						...studio.sounds.map(sound => ({ value: sound.audioId, label: `🐾 ${sound.name}` })),
					],
					value: track.pads?.[index]?.audioId || '',
					onChange: ({ value }) => studio.useSound(track, value || null, index),
				}),
			),
	),
];
