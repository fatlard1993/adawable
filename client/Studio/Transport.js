import { Button, Component, ContextMenu, Input, Link, Select, Toolbar, styled } from '@vanilla-bean/components';

import { NOTE_NAMES, SCALES, STEPS_PER_BAR } from '../engine/music';
import { paths } from '../paths';

import { isArcade, arcadeButton } from '../arcadeMode';

import coverEditor from '../Cover/CoverEditor';

import gearDialog from './GearDialog';
import soundLibrary from './SoundLibrary';
import tunerDialog from './TunerDialog';

/** The bar sits at the top of the page, so its hints open downward, clear of the buttons */
const below = textContent => ({ textContent, position: 'bottom' });

const Bar = styled(
	Toolbar,
	({ colors, fontSize, fonts }) => `
		& .position {
			${fonts.kodeMono}
			font-size: ${fontSize.lg};
			min-width: 4.5em;
			text-align: center;
			padding: 2px 8px;
			border-radius: 6px;
			background: ${colors.blackish()};
		}

		& input[type='number'] {
			width: 4.5em;
		}

		& select {
			flex: none;
			width: auto;
		}

		& .group {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 4px;
		}

		& .midi-light {
			width: 8px;
			height: 8px;
			border-radius: 50%;
			background: ${colors.alpha(colors.white, 0.15)};
			transition: background 0.3s;
		}

		& .midi-light.on {
			background: ${colors.green};
			transition: none;
		}

		& .record[aria-pressed='true'] {
			color: ${colors.red};
			animation: pulse 1s infinite;
		}

		@keyframes pulse {
			50% { opacity: 0.5; }
		}
	`,
);

export default class Transport extends Component {
	static schema = { studio: {} };

	build() {
		const studio = (this.studio = this.options.studio);
		const { song } = studio;

		this.play = new Button({ icon: 'play', tooltip: below('Play (space)'), onPointerPress: () => studio.togglePlay() });
		this.record = new Button({
			icon: 'circle',
			addClass: 'record',
			variant: 'flat',
			tooltip: below('Record onto the selected track (Ctrl+R)'),
			pressed: false,
			onPointerPress: () => studio.toggleRecord(),
		});
		this.loop = new Button({
			icon: 'repeat',
			variant: 'flat',
			tooltip: below('Loop the yellow part (drag on the bar numbers to move it)'),
			pressed: song.loop.on,
			onPointerPress: () => studio.change(() => (studio.song.loop.on = !studio.song.loop.on)),
		});
		this.metronome = new Button({
			icon: 'stopwatch',
			variant: 'flat',
			tooltip: below('Click track'),
			pressed: song.metronome,
			onPointerPress: () => studio.change(() => (studio.song.metronome = !studio.song.metronome)),
		});
		this.countIn = new Button({
			icon: 'hourglass-start',
			variant: 'flat',
			tooltip: below('Count in: four clicks before recording starts'),
			pressed: Boolean(song.countIn),
			onPointerPress: () => studio.change(() => (studio.song.countIn = !studio.song.countIn)),
		});
		this.loopRecord = new Select({
			addClass: 'full-studio',
			'aria-label': 'What recording over the loop does',
			title: 'What recording over the loop does',
			options: [
				{ value: 'stack', label: 'Loop: stack takes' },
				{ value: 'replace', label: 'Loop: re-record' },
			],
			value: song.loopRecord || 'stack',
			onChange: ({ value }) => studio.change(() => (studio.song.loopRecord = value)),
		});
		this.position = new Component({ addClass: 'position', textContent: '1.1' });
		this.bpm = new Input({
			addClass: 'full-studio',
			type: 'number',
			'aria-label': 'Speed in beats per minute',
			title: 'Speed (beats per minute)',
			min: 40,
			max: 220,
			value: song.bpm,
			onChange: ({ value }) => {
				const bpm = Math.max(40, Math.min(220, Math.round(Number(value) || 100)));
				studio.change(() => (studio.song.bpm = bpm));
				this.bpm.options.value = bpm;
			},
		});
		this.key = new Select({
			addClass: 'full-studio',
			'aria-label': 'Key',
			title: 'Key',
			options: NOTE_NAMES.map((label, value) => ({ label, value })),
			value: song.key,
			onChange: ({ value }) => studio.change(() => (studio.song.key = Number(value))),
		});
		this.scale = new Select({
			addClass: 'full-studio',
			'aria-label': 'Scale',
			title: "Which notes to use: Happy is major, Moody is minor, Can't miss is pentatonic",
			options: Object.entries(SCALES).map(([value, { label }]) => ({ value, label })),
			value: song.scale,
			onChange: ({ value }) => studio.change(() => (studio.song.scale = value)),
		});
		this.undo = new Button({
			icon: 'rotate-left',
			variant: 'flat',
			tooltip: below('Undo (Ctrl+Z)'),
			onPointerPress: () => studio.undo(),
		});
		this.redo = new Button({
			icon: 'rotate-right',
			variant: 'flat',
			tooltip: below('Redo (Ctrl+Shift+Z)'),
			onPointerPress: () => studio.redo(),
		});
		this.midiLight = new Component({ addClass: 'midi-light', title: 'Lights up when MIDI comes in' });
		const fadeMenu = new ContextMenu({ sticky: true, items: [] });
		const fadeItems = () => {
			const choice = (key, bars) => ({
				textContent: bars ? `${bars} bar${bars === 1 ? '' : 's'}` : 'None',
				detail: (studio.song[key] || 0) === bars ? '✓ chosen' : '',
				onPointerPress: () => {
					studio.change(song => (song[key] = bars || undefined));
					fadeMenu.options.items = fadeItems();
				},
			});
			return [
				{ heading: 'Fade the song in' },
				...[0, 1, 2, 4].map(bars => choice('fadeIn', bars)),
				{ heading: 'Fade the song out' },
				...[0, 2, 4, 8].map(bars => choice('fadeOut', bars)),
			];
		};
		this.addCleanup('fadeMenu', () => fadeMenu.destroy());
		this.fades = new Button({
			icon: 'water',
			variant: 'flat',
			tooltip: below('Fade the whole song in and out'),
			onPointerPress: () => {
				fadeMenu.options.items = fadeItems();
				fadeMenu.open({ anchor: this.fades });
			},
		});
		this.tuner = new Button({
			icon: 'guitar',
			variant: 'flat',
			tooltip: below('Tuner'),
			onPointerPress: () => tunerDialog(studio),
		});
		this.sounds = new Button({
			icon: 'paw',
			variant: 'flat',
			tooltip: below('Sounds: recorded on phones, or made from words'),
			onPointerPress: () => soundLibrary(studio),
		});
		this.cover = new Button({
			icon: 'palette',
			variant: 'flat',
			tooltip: below('Draw a cover for the song'),
			onPointerPress: () =>
				coverEditor({
					cover: studio.song.cover,
					title: `A cover for ${studio.record.name}`,
					onSave: cover => studio.change(song => (song.cover = cover)),
				}),
		});
		this.karaoke = new Button({
			icon: 'microphone-lines',
			variant: 'flat',
			tooltip: below('Karaoke: sing along with the lyrics'),
			onPointerPress: () => studio.openKaraoke(),
		});
		this.gear = new Button({
			addClass: 'full-studio',
			icon: 'plug',
			variant: 'flat',
			tooltip: below('Your gear: audio interface and MIDI'),
			onPointerPress: () => gearDialog(studio),
		});
		const saveMenu = new ContextMenu({
			items: [
				{ textContent: 'Save as a WAV', detail: 'To listen to anywhere', onPointerPress: () => studio.exportWav() },
				...(isArcade()
					? []
					: [
							{
								textContent: 'Save as a song file',
								detail: 'To open in adawable on another computer',
								onPointerPress: () => studio.exportSongFile(),
							},
						]),
			],
		});
		this.addCleanup('saveMenu', () => saveMenu.destroy());
		this.export = new Button({
			icon: 'download',
			variant: 'flat',
			tooltip: below('Save the song'),
			onPointerPress: () => saveMenu.open({ anchor: this.export }),
		});

		new Bar({
			variant: 'bar',
			heading: studio.record.name,
			appendTo: this,
			append: [
				new Link({
					icon: 'arrow-left',
					addClass: 'start',
					variant: 'flat',
					href: `#${paths.songs}`,
					'aria-label': 'All songs',
					tooltip: false,
				}),
				new Component({
					addClass: 'group',
					append: [
						new Button({
							icon: 'backward-step',
							variant: 'flat',
							tooltip: below('Back to the start'),
							onPointerPress: () =>
								studio.engine.seek(studio.song.loop.on ? studio.song.loop.start * STEPS_PER_BAR : 0),
						}),
						this.play,
						this.record,
						this.position,
						this.loop,
						this.metronome,
						this.countIn,
						this.loopRecord,
					],
				}),
				new Component({ addClass: 'group', append: [this.bpm, this.key, this.scale] }),
				new Component({
					addClass: 'group',
					append: [
						this.undo,
						this.redo,
						this.export,
						this.fades,
						this.tuner,
						this.sounds,
						this.cover,
						this.karaoke,
						this.gear,
						this.midiLight,
						arcadeButton({ beforeReload: () => studio.flush() }),
					],
				}),
			],
		});

		this.sync();
	}

	sync() {
		const { studio } = this;
		if (this.showingPlaying !== studio.engine.playing) {
			this.showingPlaying = studio.engine.playing;
			this.play.options.icon = studio.engine.playing ? 'stop' : 'play';
			this.play.options.tooltip = below(studio.engine.playing ? 'Stop (space)' : 'Play (space)');
		}
		this.record.options.pressed = studio.recording;
		this.loop.options.pressed = studio.song.loop.on;
		this.metronome.options.pressed = studio.song.metronome;
		this.countIn.options.pressed = Boolean(studio.song.countIn);
		this.undo.options.disabled = !studio.history.canUndo;
		this.redo.options.disabled = !studio.history.canRedo;
		if (Number(this.bpm.options.value) !== studio.song.bpm) this.bpm.options.value = studio.song.bpm;
		if (Number(this.key.options.value) !== studio.song.key) this.key.options.value = studio.song.key;
		if (this.loopRecord.options.value !== (studio.song.loopRecord || 'stack'))
			this.loopRecord.options.value = studio.song.loopRecord || 'stack';
		if (this.scale.options.value !== studio.song.scale) this.scale.options.value = studio.song.scale;
	}

	flashMidi() {
		this.midiLight.elem.classList.add('on');
		clearTimeout(this.midiTimer);
		this.midiTimer = setTimeout(() => this.midiLight.elem.classList.remove('on'), 80);
	}

	showPosition(step) {
		const whole = Math.floor(step);
		const text = `${Math.floor(whole / STEPS_PER_BAR) + 1}.${Math.floor((whole % STEPS_PER_BAR) / 4) + 1}`;
		if (text !== this.shownPosition) this.position.elem.textContent = this.shownPosition = text;
	}
}
