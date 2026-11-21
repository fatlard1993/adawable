import {
	Button,
	Card,
	Code,
	Component,
	Dialog,
	EmptyState,
	Input,
	Label,
	Notify,
	SectionLabel,
	Select,
	failureReason,
	styled,
} from '@vanilla-bean/components';

import { deleteSound, generateStatus, getSounds } from '../api';
import { isArcade } from '../arcadeMode';
import { paths } from '../paths';

import { phoneLinks, qrCanvas } from '../live/phone';

const Body = styled(
	Component,
	({ colors, fontSize, space }) => `
		display: flex;
		flex-direction: column;
		gap: ${space.sm};
		min-width: min(520px, 90vw);

		& .sound {
			display: flex;
			align-items: center;
			gap: ${space.sm};
		}

		& .about {
			flex: 1;
			min-width: 0;
		}

		& .name {
			font-weight: bold;
		}

		& .detail,
		& .note {
			font-size: ${fontSize.sm};
			color: ${colors.muted};
		}

		& .make {
			display: flex;
			gap: ${space.sm};
			flex-wrap: wrap;
			align-items: center;
		}

		& .make select {
			width: auto;
		}

		& .phone {
			display: flex;
			gap: ${space.md};
			align-items: center;
			flex-wrap: wrap;
		}
	`,
);

/**
 * Making sounds from words with ElevenLabs, when the studio has a key: a sound for the library, an instrument to play
 * on keys, a drum kit on a new drum track, or a loop to the song's tempo and key at the playhead
 */
const makeSection = async (studio, refresh) => {
	const status = await generateStatus();
	if (!status.ready) return [];
	const left = new Component({ addClass: 'note' });
	const showLeft = ({ left: seconds = 0, budget }) => {
		left.options.textContent = `${Math.floor(seconds)} of ${budget} seconds of new sound left today. Words made before come back free; asking for the same thing again right away makes a new take.`;
	};
	const [shortest, longest] = status.loopSeconds ?? [3, 60];
	const fitting = [1, 2, 4, 8, 16].filter(count => {
		const seconds = count * studio.barSeconds;
		return seconds >= shortest && seconds <= longest;
	});
	const words = new Input({ value: '', placeholder: 'A goat sneezing, a robot junkyard, a warm cello...' });
	const bars = new Select({
		'aria-label': 'How many bars the loop is',
		options: fitting.map(count => ({ value: String(count), label: `${count} bar${count > 1 ? 's' : ''}` })),
		value: String(fitting.includes(4) ? 4 : fitting[0]),
	});
	const busy = [];
	const make = work => async () => {
		const description = words.options.value.trim();
		if (!description) return words.elem.querySelector('input')?.focus();
		busy.forEach(button => (button.options.disabled = true));
		try {
			await work(description);
		} finally {
			busy.forEach(button => (button.options.disabled = false));
			refresh();
			showLeft(await generateStatus());
		}
	};
	const button = (icon, textContent, work, variant) => {
		const made = new Button({ icon, textContent, size: 'small', variant, onPointerPress: make(work) });
		busy.push(made);
		return made;
	};
	showLeft(status);
	words.elem.addEventListener(
		'keydown',
		event => event.key === 'Enter' && make(description => studio.makeSound(description, 1.5))(),
	);
	return [
		new SectionLabel({ textContent: 'Make it with ElevenLabs' }),
		new Label('What should it sound like?', words),
		new Component({
			addClass: 'make',
			append: [
				button('wand-magic-sparkles', 'Sound', description => studio.makeSound(description, 1.5)),
				button('music', 'Instrument', description => studio.makeInstrument(description), 'flat'),
				button('drum', 'Drum kit', description => studio.makeKit(description), 'flat'),
				...(fitting.length
					? [
							button('repeat', 'Loop', description => studio.makeLoop(description, Number(bars.options.value)), 'flat'),
							bars,
						]
					: []),
			],
		}),
		left,
	];
};

/** Sounds from the field recorder and ElevenLabs, ready to drop into the song at the playhead */
export default async function soundLibrary(studio) {
	const list = new Component({ style: { display: 'flex', flexDirection: 'column', gap: '8px' } });
	const preview = { audio: null };

	const load = async () => {
		const result = await getSounds();
		if (result.status === 'error') {
			list.options.content = new EmptyState({
				icon: 'triangle-exclamation',
				title: "Couldn't load the sounds",
				message: failureReason(result),
				action: { textContent: 'Try again', onPointerPress: load },
			});
			return;
		}
		const sounds = result.body.sort((a, b) => (b.recordedAt || 0) - (a.recordedAt || 0));
		if (sounds.length !== studio.sounds?.length) studio.loadSounds();
		list.options.content = sounds.length
			? sounds.map(sound => row(sound))
			: new EmptyState({
					icon: 'paw',
					title: 'No sounds yet',
					message: 'Record some with a phone: barks, bleats, buckets, anything.',
				});
	};

	const row = sound =>
		new Card(
			{ addClass: 'sound' },
			new Button({
				icon: 'play',
				variant: 'flat',
				tooltip: `Hear ${sound.name}`,
				onPointerPress: () => {
					preview.audio?.pause();
					preview.audio = new Audio(`/api/audio/${sound.audioId}`);
					preview.audio.play();
				},
			}),
			new Component({
				addClass: 'about',
				append: [
					new Component({ addClass: 'name', textContent: sound.name }),
					new Component({
						addClass: 'detail',
						textContent: [
							sound.by,
							sound.duration ? `${sound.duration.toFixed(1)}s` : '',
							sound.recordedAt ? new Date(sound.recordedAt).toLocaleDateString() : '',
						]
							.filter(Boolean)
							.join(' · '),
					}),
				],
			}),
			new Button({
				icon: 'plus',
				textContent: 'Add to song',
				size: 'small',
				onPointerPress: () => studio.addSound(sound),
			}),
			new Button({
				icon: 'music',
				textContent: 'Play on keys',
				size: 'small',
				variant: 'flat',
				onPointerPress: () => studio.soundInstrument(sound),
			}),
			...(isArcade()
				? []
				: [
						new Button({
							icon: 'trash',
							variant: 'flat',
							tooltip: 'Take it out of the library (songs using it keep it)',
							onPointerPress: async () => {
								if (
									!(await Dialog.confirm({
										header: `Remove "${sound.name}" from the library?`,
										body: 'Songs that use it keep it.',
										confirmLabel: 'Remove',
										intent: 'danger',
									}))
								)
									return;
								const result = await deleteSound(sound.id);
								if (result.status === 'error')
									new Notify({ intent: 'danger', content: `Couldn't remove it: ${failureReason(result)}` });
								load();
							},
						}),
					]),
		);

	const [link] = await phoneLinks(paths.field);
	const making = await makeSection(studio, () => load());
	const body = new Body({
		append: [
			...making,
			new SectionLabel({ textContent: 'Record on a phone' }),
			new Component({
				addClass: 'phone',
				append: [
					qrCanvas(link, 150),
					new Component({
						style: { flex: 1, minWidth: '200px' },
						append: [
							new Component({
								addClass: 'note',
								textContent:
									'Scan this with a phone on the Wi-Fi, then head outside. Recordings stay on the phone if the Wi-Fi drops, and show up here when it comes back.',
							}),
							new Code({ code: link, language: 'url', copyButton: true }),
						],
					}),
				],
			}),
			new SectionLabel({ textContent: 'Sounds' }),
			list,
		],
	});

	list.options.content = new EmptyState({ loading: true });
	load();
	const refresh = setInterval(load, 8000);

	new Dialog({
		header: 'Sounds',
		size: 'large',
		body,
		buttons: [{ textContent: 'Refresh', variant: 'flat' }, 'Close'],
		onButtonPress: ({ button, closeDialog }) => (button === 'Close' ? closeDialog() : load()),
		onClose: () => {
			clearInterval(refresh);
			preview.audio?.pause();
		},
	});
}
