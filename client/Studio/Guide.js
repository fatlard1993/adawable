import { Button, Component, styled } from '@vanilla-bean/components';

import coverEditor from '../Cover/CoverEditor';
import {
	GUIDE_STEPS,
	SONG_TYPES,
	guideStep,
	madeStep,
	partTrack,
	readyStep,
	rollPart,
	spreadPart,
} from '../engine/guide';
import { STEPS_PER_BAR } from '../engine/music';
import { createTrack } from '../engine/song';

const Panel = styled(
	Component,
	({ colors, fontSize, space }) => `
		display: grid;
		gap: ${space.sm};
		padding: ${space.md};
		background: ${colors.alpha(colors.purple, 0.18)};
		border-bottom: 1px solid ${colors.border};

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

		@media (max-width: 600px) {
			& .steps span:not(.now) {
				display: none;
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
		}

		& .actions .next {
			margin-left: auto;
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

const nextLabel = ({ made, last }) => {
	if (!made) return 'Skip';
	return last ? 'Finish' : 'Sounds good, next!';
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
		this.shown = null;
		this.sync();
	}

	get studio() {
		return this.options.studio;
	}

	get song() {
		return this.studio.song;
	}

	/** Re-draws when the step changes from anywhere: a press here, an undo, the song arriving */
	sync() {
		const about = `${this.song.guide?.step}:${this.studio.recording}:${this.studio.engine.playing}:${this.made()}`;
		if (about === this.shown) return;
		this.shown = about;
		this.options.content = this.song.guide ? this.face() : [];
	}

	made() {
		const step = guideStep(this.song);
		return Boolean(step) && madeStep(this.song, step);
	}

	/** Lines the song up for the step showing now and opens its part to tap notes into */
	enter() {
		const step = guideStep(this.song);
		if (!step || step.part === 'singing') {
			if (this.song.loop.on) this.studio.change(song => (song.loop = { ...song.loop, on: false }));
			this.studio.engine.seek(0);
			const singing = partTrack(this.song, 'singing');
			this.studio.select({ trackId: singing?.id ?? this.song.tracks[0]?.id });
			return;
		}
		let ready = {};
		this.studio.change(song => (ready = readyStep(song, step)), { structure: true });
		if (!ready.clip) return;
		this.studio.engine.seek(this.song.loop.start * STEPS_PER_BAR);
		this.studio.select({ trackId: ready.track.id, clipId: ready.clip.id });
	}

	go(index) {
		this.studio.engine.stop();
		const step = guideStep(this.song);
		this.studio.change(
			song => {
				if (step && index > song.guide.step) spreadPart(song, step);
				song.guide = { ...song.guide, step: index };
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
		let ready = {};
		this.studio.change(song => (ready = readyStep(song, step)));
		if (!ready.track) return;
		this.studio.engine.stop();
		this.studio.engine.seek(this.song.loop.start * STEPS_PER_BAR);
		this.studio.select({ trackId: ready.track.id, clipId: ready.clip.id });
		return this.studio.toggleRecord();
	}

	sing() {
		if (this.studio.recording) return this.studio.engine.stop();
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
		return this.studio.toggleRecord();
	}

	listen() {
		if (this.studio.engine.playing) return this.studio.engine.stop();
		const step = guideStep(this.song);
		this.studio.engine.play(step && step.part !== 'singing' ? this.song.loop.start * STEPS_PER_BAR : 0);
	}

	finish() {
		this.studio.engine.stop();
		this.studio.change(song => delete song.guide, { structure: true });
		this.studio.closeGuide();
	}

	face() {
		const { guide } = this.song;
		const type = SONG_TYPES[guide.type];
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
							textContent: `${progress(this.song, index) === 'done' ? '✓' : each.emoji} ${each.title}`,
						}),
				),
				new Component({ tag: 'span', addClass: step ? 'later' : 'now', textContent: '🎉 Done' }),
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

		const last = guide.step === GUIDE_STEPS.length - 1;
		const next = new Button({
			icon: 'arrow-right',
			addClass: 'next',
			variant: made ? undefined : 'flat',
			textContent: nextLabel({ made, last }),
			onPointerPress: () => this.go(guide.step + 1),
		});

		const actions =
			step.part === 'singing'
				? [
						new Button({
							icon: recording ? 'stop' : 'microphone',
							textContent: singLabel({ recording, made }),
							onPointerPress: () => this.sing(),
						}),
						made && listen,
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
						listen,
						made &&
							new Button({ icon: 'eraser', variant: 'flat', textContent: 'Clear', onPointerPress: () => this.clear() }),
					];

		return [
			steps,
			new Component({ addClass: 'title', textContent: `${step.emoji} ${step.title}` }),
			new Component({ addClass: 'tell', textContent: step.tell }),
			new Component({ addClass: 'actions', append: [back, ...actions, next].filter(Boolean) }),
		];
	}
}
