import { Button, Component, Dialog, Input, Label, SectionLabel, Select, styled } from '@vanilla-bean/components';

import { level } from '../engine/Graph';

import Gear from './Gear';

const Fields = styled(
	Component,
	({ colors, fontSize, space }) => `
		display: grid;
		gap: ${space.md};

		& .note {
			font-size: ${fontSize.sm};
			color: ${colors.muted};
		}

		& .meters {
			display: flex;
			gap: ${space.xs};
			align-items: end;
			height: 56px;
		}

		& .meter {
			flex: 1;
			max-width: 34px;
			height: 100%;
			display: flex;
			flex-direction: column;
			justify-content: end;
			align-items: center;
			gap: 2px;
			font-size: ${fontSize.xs};
			color: ${colors.muted};
		}

		& .bar {
			width: 100%;
			flex: 1;
			position: relative;
			border-radius: 3px;
			background: ${colors.alpha(colors.white, 0.08)};
			overflow: hidden;
		}

		& .fill {
			position: absolute;
			left: 0;
			right: 0;
			bottom: 0;
			height: 0;
			background: ${colors.green};
		}
	`,
);

const deviceOptions = (devices, fallback) => [
	{ value: '', label: fallback },
	...devices
		.filter(({ deviceId }) => deviceId && deviceId !== 'default')
		.map(({ deviceId, label }, index) => ({ value: deviceId, label: label || `Device ${index + 1}` })),
];

/** Where sound and notes come from and go to; changes apply as they're made */
export default async function gearDialog(studio) {
	const { gear, engine } = studio;
	const { inputs, outputs } = await gear.audioDevices().catch(() => ({ inputs: [], outputs: [] }));
	const meters = new Component({ addClass: 'meters' });
	const channelNote = new Component({ addClass: 'note' });
	let fills = [];

	const showChannels = () => {
		const analysers = engine.inputLevels();
		channelNote.options.textContent = engine.input
			? `${engine.input.channels} input channel${engine.input.channels === 1 ? '' : 's'} coming in. Make some noise to see which is which.`
			: 'Turn on the input to see its channels.';
		fills = analysers.map(() => new Component({ addClass: 'fill' }));
		meters.options.content = analysers.map(
			(_, index) =>
				new Component({
					addClass: 'meter',
					append: [new Component({ addClass: 'bar', append: fills[index] }), String(index + 1)],
				}),
		);
	};

	const listen = async () => {
		try {
			await studio.openInput();
			dialog.close();
			gearDialog(studio);
		} catch (error) {
			channelNote.options.textContent = `Couldn't open the input: ${error.message}`;
		}
	};

	const fields = [
		new SectionLabel({ textContent: 'Audio' }),
		new Label(
			'Input (your interface, for guitars and mics)',
			new Select({
				options: deviceOptions(inputs, 'System default'),
				value: gear.settings.audioInput,
				onChange: async ({ value }) => {
					gear.set({ audioInput: value });
					engine.setInput(null);
					if (value) await listen();
				},
			}),
		),
		channelNote,
		meters,
	];

	if (!engine.input)
		fields.push(new Button({ textContent: 'Turn on the input', icon: 'microphone', onPointerPress: listen }));

	if (Gear.canPickOutput) {
		fields.push(
			new Label(
				'Output (speakers or headphones)',
				new Select({
					options: deviceOptions(outputs, 'System default'),
					value: gear.settings.audioOutput,
					onChange: ({ value }) => {
						gear.set({ audioOutput: value });
						studio.applyOutput();
					},
				}),
			),
		);
	}

	fields.push(
		new Label(
			'Recording offset in milliseconds (if takes land late, make this bigger)',
			new Input({
				type: 'number',
				value: gear.settings.offsetMs,
				onChange: ({ value }) => gear.set({ offsetMs: Number(value) || 0 }),
			}),
		),
		new SectionLabel({ textContent: 'MIDI' }),
	);

	if (gear.midiError) fields.push(new Component({ addClass: 'note', textContent: gear.midiError }));
	else {
		const ports = list =>
			list.map(({ id, name, manufacturer }) => ({
				value: id,
				label: manufacturer && !name.includes(manufacturer) ? `${manufacturer} ${name}` : name,
			}));
		fields.push(
			new Label(
				'Play the selected track from',
				new Select({
					options: [
						{ value: 'all', label: 'Any MIDI keyboard or pads' },
						{ value: 'none', label: 'Nothing' },
						...ports(gear.midiInputs),
					],
					value: gear.settings.midiInput,
					onChange: ({ value }) => gear.set({ midiInput: value }),
				}),
			),
			new Label(
				'Send MIDI to (for tracks set to MIDI out, and the clock)',
				new Select({
					options: [{ value: '', label: 'Nothing' }, ...ports(gear.midiOutputs)],
					value: gear.settings.midiOutput,
					onChange: ({ value }) => {
						gear.set({ midiOutput: value });
						studio.applyMidi();
					},
				}),
			),
			new Label(
				{ label: 'Send tempo and start/stop, so a Circuit plays along', variant: 'inline-after' },
				new Input({
					type: 'checkbox',
					value: gear.settings.clock,
					onChange: ({ value }) => {
						gear.set({ clock: value });
						studio.applyMidi();
					},
				}),
			),
			new Component({
				addClass: 'note',
				textContent: gear.midiInputs.length
					? `Found: ${gear.midiInputs.map(({ name }) => name).join(', ')}`
					: 'No MIDI gear found yet. Plug it in and it shows up here.',
			}),
		);
	}

	showChannels();

	let frame;
	const draw = () => {
		frame = requestAnimationFrame(draw);
		engine.input?.analysers.forEach((analyser, index) => {
			if (fills[index]) fills[index].elem.style.height = `${Math.round(Math.min(1, level(analyser) * 1.5) * 100)}%`;
		});
	};
	draw();

	const dialog = new Dialog({
		header: 'Your gear',
		size: 'fit',
		body: new Fields({ append: fields }),
		buttons: ['Close'],
		onButtonPress: ({ closeDialog }) => closeDialog(),
		onClose: () => cancelAnimationFrame(frame),
	});
}
