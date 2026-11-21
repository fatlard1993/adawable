import { Button, Component, Input, Notify, Select, styled } from '@vanilla-bean/components';

import { generateStatus } from '../api';
import coverEditor from '../Cover/CoverEditor';
import {
	GUIDE_STEPS,
	SONG_TYPES,
	dropEmptyPart,
	guideStep,
	homeClip,
	homeSpan,
	madeStep,
	padPitches,
	partPrint,
	partTrack,
	readyStep,
	rollPart,
	spreadPart,
	stepReady,
} from '../engine/guide';
import { DRUM_VOICES } from '../engine/instruments';
import { NOTE_NAMES, STEPS_PER_BAR } from '../engine/music';
import { createTrack } from '../engine/song';
import { heldByKeys } from '../heldByKeys';

const Panel = styled(
	Component,
	({ colors, fontSize, space }) => `
		display: grid;
		gap: ${space.sm};
		padding: ${space.md};
		background: ${colors.alpha(colors.purple, 0.18)};
		border-bottom: 1px solid ${colors.border};

		& .face {
			display: grid;
			gap: ${space.sm};
		}

		& .steps {
			display: flex;
			gap: 6px;
			flex-wrap: wrap;
			align-items: center;
			font-size: ${fontSize.sm};
			color: ${colors.muted};
		}

		& .steps span {
			padding: 2px 8px;
			border-radius: 999px;
			background: ${colors.alpha(colors.white, 0.06)};
		}

		& .steps span.skipped {
			text-decoration: line-through;
			opacity: 0.6;
		}

		& .steps span.done {
			color: ${colors.green};
		}

		& .steps .count {
			display: none;
		}

		@media (max-width: 600px) {
			& .steps span:not(.now) {
				display: none;
			}

			& .steps .count {
				display: inline;
			}
		}

		& .steps span.now {
			color: ${colors.white};
			background: ${colors.alpha(colors.purple, 0.6)};
			font-weight: bold;
		}

		& .title {
			font-size: ${fontSize.xl};
			font-weight: bold;
		}

		& .tell {
			color: ${colors.alpha(colors.white, 0.85)};
		}

		& .actions {
			display: flex;
			gap: ${space.sm};
			flex-wrap: wrap;
			align-items: center;
		}

		& .actions select {
			width: auto;
		}

		& .actions .next {
			margin-left: auto;
		}

		& .make {
			display: flex;
			gap: ${space.sm};
			flex-wrap: wrap;
			align-items: center;
		}

		& .make > :first-child {
			flex: 1;
			min-width: 12em;
		}

		& .pads {
			display: grid;
			grid-template-columns: repeat(8, 1fr);
			gap: ${space.xs};
		}

		@media (max-width: 600px) {
			& .pads {
				grid-template-columns: repeat(4, 1fr);
			}
		}

		& .pads button {
			min-height: 3.6em;
			border: none;
			border-radius: 10px;
			color: ${colors.white};
			font-weight: bold;
			font-size: ${fontSize.sm};
			touch-action: none;
			user-select: none;
		}

		& .pads button.held {
			filter: brightness(1.6);
			transform: scale(0.96);
		}
	`,
);

const progress = (song, index) => {
	const now = song.guide.step;
	if (index === now) return 'now';
	if (index > now) return 'later';
	return madeStep(song, GUIDE_STEPS[index]) ? 'done' : 'skipped';
};

const listenLabel = ({ stopping, step }) => {
	if (stopping) return 'Stop';
	return step ? 'Listen' : 'Play the whole song';
};

const singLabel = ({ recording, made }) => {
	if (recording) return 'Stop singing';
	return made ? 'Sing it again' : 'Sing';
};

/**
 * The walk through making a song: one big part at a time, each made over a looping section and then copied to the
 * rest of the song, until the whole thing is there to listen to
 */
export default class Guide extends Panel {
	static schema = { studio: {} };

	build() {
		this.addClass('Guide');
		this.faceBox = new Component({ addClass: 'face', appendTo: this });
		this.padBox = new Component({ addClass: 'pads', appendTo: this });
		this.held = new Set();
		this.addCleanup('pads', () => this.releasePads());
		this.shown = null;
		this.makeWords = new Input({ value: '', 'aria-label': 'What it should sound like' });
		this.makeWords.elem.addEventListener('keydown', event => event.key === 'Enter' && this.makeSound());
		this.making = false;
		generateStatus().then(({ ready }) => {
			this.canMake = ready;
			this.shown = null;
			if (this.elem.isConnected) this.sync();
		});
		this.sync();
	}

	get studio() {
		return this.options.studio;
	}

	get song() {
		return this.studio.song;
	}

	/** Re-draws when anything it shows changes, from anywhere: a press here, an undo, recording starting */
	sync() {
		const { guide } = this.song;
		this.elem.style.display = guide ? '' : 'none';
		const step = guideStep(this.song);
		const about = `${guide?.step}:${this.canMake}:${this.making}:${this.studio.recording}:${this.studio.engine.playing}:${this.made()}:${this.song.loopRecord}:${Boolean(step && homeSpan(this.song, step))}`;
		if (about !== this.shown) {
			this.shown = about;
			this.faceBox.options.content = guide ? this.face() : [];
		}
		this.syncPads(step);
	}

	made() {
		const step = guideStep(this.song);
		return Boolean(step) && madeStep(this.song, step);
	}

	/** Lines the song up for the step showing now: the loop over its home, and its part open to tap notes into */
	enter() {
		const step = guideStep(this.song);
		if (!step || step.part === 'singing') {
			this.studio.engine.seek(0);
			const singing = partTrack(this.song, 'singing');
			this.studio.select({ trackId: singing?.id ?? this.song.tracks[0]?.id });
			return;
		}
		if (!stepReady(this.song, step)) this.studio.change(song => readyStep(song, step), { structure: true });
		const track = partTrack(this.song, step.part);
		const clip = homeClip(this.song, step);
		if (!clip) return;
		this.studio.engine.seek(this.song.loop.start * STEPS_PER_BAR);
		this.studio.select({ trackId: track.id, clipId: clip.id });
	}

	/** Moves to another step as one change, so a single undo steps back */
	go(index) {
		this.studio.engine.stop();
		this.makeWords.options.value = '';
		const leaving = guideStep(this.song);
		this.studio.change(
			song => {
				if (leaving && index > song.guide.step) {
					const print = partPrint(song, leaving);
					const spread = song.guide.spread || {};
					if (spread[leaving.id] !== print && spreadPart(song, leaving))
						song.guide.spread = { ...spread, [leaving.id]: print };
					dropEmptyPart(song, leaving);
				}
				song.guide = { ...song.guide, step: index };
				const arriving = guideStep(song);
				if (arriving?.home) readyStep(song, arriving);
				else song.loop = { ...song.loop, on: false };
			},
			{ structure: true },
		);
		this.enter();
	}

	roll() {
		const step = guideStep(this.song);
		let ready = {};
		this.studio.change(song => {
			ready = readyStep(song, step);
			if (ready.clip) ready.clip.notes = rollPart(song, step);
		});
		if (!ready.clip) return;
		this.studio.select({ trackId: ready.track.id, clipId: ready.clip.id });
		if (!this.studio.engine.playing) this.studio.engine.play(this.song.loop.start * STEPS_PER_BAR);
	}

	clear() {
		const step = guideStep(this.song);
		this.studio.engine.stop();
		this.studio.change(song => {
			const { clip } = readyStep(song, step);
			if (clip) clip.notes = [];
		});
	}

	playAlong() {
		if (this.studio.recording) return this.studio.engine.stop();
		const step = guideStep(this.song);
		this.enter();
		const track = partTrack(this.song, step.part);
		if (!track || !homeSpan(this.song, step)) return;
		this.studio.engine.stop();
		this.studio.engine.seek(this.song.loop.start * STEPS_PER_BAR);
		return this.studio.toggleRecord();
	}

	async sing() {
		if (this.studio.recording) return this.studio.engine.stop();
		try {
			await this.studio.openInput();
		} catch {
			new Notify({
				intent: 'warning',
				content: "The microphone isn't working. Check it's plugged in and allowed, or press Skip.",
			});
			return;
		}
		let singing = partTrack(this.song, 'singing');
		if (!singing) {
			singing = createTrack({
				kind: 'audio',
				part: 'singing',
				name: '🎤 Singing',
				input: { channel: 0, stereo: false },
			});
			this.studio.change(song => song.tracks.push(singing), { structure: true });
		}
		this.studio.engine.stop();
		this.studio.engine.seek(0);
		this.studio.select({ trackId: singing.id });
		return this.studio.toggleRecord({ replace: true });
	}

	/** Makes the part's sound from words with ElevenLabs: a kit on the beat's pads, an instrument for the others */
	async makeSound() {
		const step = guideStep(this.song);
		const description = this.makeWords.options.value.trim() || this.makeWords.options.placeholder;
		const track = step && partTrack(this.song, step.part);
		if (!track || this.making || !description) return;
		this.making = true;
		this.sync();
		let made = false;
		try {
			made =
				step.part === 'drums'
					? await this.studio.makeKit(description, track)
					: await this.studio.makeInstrument(description, track);
		} finally {
			this.making = false;
			this.shown = null;
			this.sync();
		}
		this.enter();
		if (made && !this.studio.engine.playing && madeStep(this.song, step)) this.listen();
	}

	listen() {
		if (this.studio.engine.playing) return this.studio.engine.stop();
		const step = guideStep(this.song);
		this.studio.engine.play(step?.home ? this.song.loop.start * STEPS_PER_BAR : 0);
	}

	finish() {
		this.studio.engine.stop();
		this.studio.change(song => delete song.guide, { structure: true });
	}

	/** Big pads to play the part on, for a tablet with no keyboard: the drums, or notes from the song's scale */
	syncPads(step) {
		const track = step?.home && partTrack(this.song, step.part);
		const pitches = track ? padPitches(this.song, step.part) : [];
		const about = track ? `${track.id}:${track.color}:${pitches}` : '';
		if (about === this.padsAbout) return;
		this.padsAbout = about;
		this.releasePads();
		this.padBox.elem.style.display = track ? '' : 'none';
		this.padBox.options.content = pitches.map((pitch, index) => {
			const key = `pad:${index}`;
			const pad = new Button({
				textContent: step.part === 'drums' ? DRUM_VOICES[pitch] : NOTE_NAMES[pitch % 12],
				style: { background: `color-mix(in srgb, ${track.color} ${55 + index * 5}%, black)` },
			});
			const press = event => {
				event.preventDefault();
				if (this.held.has(key)) return;
				this.held.add(key);
				pad.elem.classList.add('held');
				this.studio.engine.resume();
				this.studio.startNote(key, track, pitch);
			};
			const release = () => {
				if (!this.held.delete(key)) return;
				pad.elem.classList.remove('held');
				this.studio.endNote(key);
			};
			pad.elem.addEventListener('pointerdown', press);
			['pointerup', 'pointerleave', 'pointercancel'].forEach(type => pad.elem.addEventListener(type, release));
			heldByKeys(pad, press, release);
			return pad;
		});
	}

	releasePads() {
		for (const key of this.held) this.studio.endNote(key);
		this.held.clear();
	}

	face() {
		const { guide } = this.song;
		const type = SONG_TYPES[guide.type] || SONG_TYPES.dance;
		const step = guideStep(this.song);
		const playing = this.studio.engine.playing;
		const recording = this.studio.recording;
		const made = this.made();

		const steps = new Component({
			addClass: 'steps',
			append: [
				`${type.emoji} ${type.label}:`,
				...GUIDE_STEPS.map(
					(each, index) =>
						new Component({
							tag: 'span',
							addClass: progress(this.song, index),
							'aria-current': progress(this.song, index) === 'now' ? 'step' : null,
							textContent: `${progress(this.song, index) === 'done' ? '✓' : each.emoji} ${each.title}`,
						}),
				),
				new Component({
					tag: 'span',
					addClass: step ? 'later' : 'now',
					'aria-current': step ? null : 'step',
					textContent: '🎉 Done',
				}),
				new Component({
					tag: 'b',
					addClass: 'count',
					textContent: step ? `${guide.step + 1} of ${GUIDE_STEPS.length}` : '',
				}),
			],
		});

		const back =
			guide.step > 0 &&
			new Button({
				icon: 'arrow-left',
				variant: 'flat',
				textContent: 'Back',
				onPointerPress: () => this.go(guide.step - 1),
			});
		const listen = new Button({
			icon: playing && !recording ? 'stop' : 'play',
			variant: 'flat',
			textContent: listenLabel({ stopping: playing && !recording, step }),
			onPointerPress: () => this.listen(),
		});

		if (!step) {
			return [
				steps,
				new Component({ addClass: 'title', textContent: '🎉 Your song is done!' }),
				new Component({
					addClass: 'tell',
					textContent: 'Listen to the whole thing, draw it a cover, then keep playing with it however you like.',
				}),
				new Component({
					addClass: 'actions',
					append: [
						back,
						listen,
						new Button({
							icon: 'palette',
							variant: 'flat',
							textContent: 'Draw a cover',
							onPointerPress: () =>
								coverEditor({
									cover: this.song.cover,
									title: `A cover for ${this.studio.record.name}`,
									onSave: cover => this.studio.change(song => (song.cover = cover)),
								}),
						}),
						new Button({
							icon: 'check',
							addClass: 'next',
							textContent: 'All done',
							onPointerPress: () => this.finish(),
						}),
					].filter(Boolean),
				}),
			];
		}

		const next = new Button({
			icon: 'arrow-right',
			addClass: 'next',
			variant: made ? undefined : 'flat',
			textContent: made ? 'Sounds good, next!' : 'Skip',
			onPointerPress: () => this.go(guide.step + 1),
		});

		if (step.home && !homeSpan(this.song, step)) {
			return [
				steps,
				new Component({ addClass: 'title', textContent: `${step.emoji} ${step.title}` }),
				new Component({
					addClass: 'tell',
					textContent: `This step is made over the ${step.home}, and the song doesn't have a section called that any more.`,
				}),
				new Component({ addClass: 'actions', append: [back, next].filter(Boolean) }),
			];
		}

		const actions =
			step.part === 'singing'
				? [
						new Button({
							icon: recording ? 'stop' : 'microphone',
							textContent: singLabel({ recording, made }),
							onPointerPress: () => this.sing(),
						}),
						listen,
					]
				: [
						new Button({
							icon: 'dice',
							textContent: made ? 'Roll another' : 'Surprise me',
							onPointerPress: () => this.roll(),
						}),
						new Button({
							icon: recording ? 'stop' : 'circle',
							variant: 'flat',
							textContent: recording ? 'Stop' : 'Play along',
							onPointerPress: () => this.playAlong(),
						}),
						new Select({
							'aria-label': 'What playing along does to the notes already there',
							options: [
								{ value: 'stack', label: '➕ Add to it' },
								{ value: 'replace', label: '🔁 Start over' },
							],
							value: this.song.loopRecord === 'replace' ? 'replace' : 'stack',
							onChange: ({ value }) => this.studio.change(song => (song.loopRecord = value)),
						}),
						listen,
						made &&
							new Button({
								icon: 'eraser',
								variant: 'flat',
								textContent: 'Clear',
								onPointerPress: () => this.clear(),
							}),
					];

		const make = this.canMake &&
			step.part !== 'singing' && [
				new Component({
					addClass: 'make',
					append: [
						this.makeWords,
						new Button({
							icon: this.making ? 'spinner' : 'wand-magic-sparkles',
							variant: 'flat',
							disabled: this.making,
							textContent: this.making
								? 'Making it...'
								: `Make ${step.part === 'drums' ? 'the drums' : 'it'} sound like that`,
							onPointerPress: () => this.makeSound(),
						}),
					],
				}),
			];
		if (make) this.makeWords.options.placeholder = step.part === 'drums' ? (type.kitIdea ?? 'Pots and pans') : (type.soundIdea ?? 'A kazoo');

		return [
			steps,
			new Component({ addClass: 'title', textContent: `${step.emoji} ${step.title}` }),
			new Component({ addClass: 'tell', textContent: step.tell }),
			new Component({ addClass: 'actions', append: [back, ...actions, next].filter(Boolean) }),
			...(make || []),
		];
	}
}
