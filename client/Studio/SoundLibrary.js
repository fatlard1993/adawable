import {
	Button,
	Card,
	Code,
	Component,
	Dialog,
	EmptyState,
	Notify,
	SectionLabel,
	failureReason,
	styled,
} from '@vanilla-bean/components';

import { deleteSound, getSounds } from '../api';
import { isKidMode } from '../kidMode';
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

		& .phone {
			display: flex;
			gap: ${space.md};
			align-items: center;
			flex-wrap: wrap;
		}
	`,
);

/** Sounds from the field recorder, ready to drop into the song at the playhead */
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
			...(isKidMode()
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
	const body = new Body({
		append: [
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
