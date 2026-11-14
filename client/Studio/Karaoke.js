import { Button, Component, FormDialog, Input, styled } from '@vanilla-bean/components';

import { lyricsText, parseLyrics } from '../engine/lyrics';
import { STEPS_PER_BAR } from '../engine/music';
import { songEnd } from '../engine/song';
import { paths } from '../paths';

import { KaraokeScreen } from '../live/KaraokeScreen';
import { showOnScreen } from '../live/phone';

const Overlay = styled(
	Component,
	({ colors, space }) => `
		position: fixed;
		inset: 0;
		z-index: 20;
		display: flex;
		flex-direction: column;
		background: radial-gradient(circle at 50% 30%, ${colors.alpha(colors.purple, 0.55)}, ${colors.blackish()} 70%);
		color: ${colors.white};

		& .controls {
			display: flex;
			flex-wrap: wrap;
			gap: ${space.sm};
			padding: ${space.md};
			justify-content: center;
		}
	`,
);

/** The sing-along screen: the song's lyrics, big, swept along in time, with the beat bouncing underneath */
export default class Karaoke extends Component {
	static schema = { studio: {} };

	build() {
		const studio = (this.studio = this.options.studio);
		this.stage = new Overlay({ appendTo: this, role: 'dialog', 'aria-label': 'Karaoke' });

		this.play = new Button({ icon: 'play', textContent: 'Sing', onPointerPress: () => this.togglePlay() });
		this.record = new Button({
			icon: 'circle',
			variant: 'flat',
			textContent: 'Record',
			onPointerPress: () => this.toggleRecord(),
		});
		this.tapButton = new Button({
			icon: 'hand-point-up',
			textContent: 'Tap: this line starts now',
			style: { display: 'none' },
			onPointerPress: () => this.tap(),
		});
		this.timingButton = new Button({
			icon: 'hand-pointer',
			variant: 'flat',
			textContent: 'Tap timing',
			pressed: false,
			onPointerPress: () => this.toggleTiming(),
		});
		new Component({
			addClass: 'controls',
			appendTo: this.stage,
			append: [
				this.play,
				this.record,
				new Button({
					icon: 'pen',
					variant: 'flat',
					textContent: 'Edit lyrics',
					onPointerPress: () => this.editLyrics(),
				}),
				this.timingButton,
				this.tapButton,
				new Button({
					icon: 'mobile-screen',
					variant: 'flat',
					textContent: 'Phone or tablet',
					onPointerPress: () => showOnScreen(paths.karaoke(studio.record.id)),
				}),
				new Button({
					icon: 'xmark',
					variant: 'flat',
					textContent: 'Close',
					onPointerPress: () => studio.closeKaraoke(),
				}),
			],
		});

		this.screen = new KaraokeScreen({ appendTo: this.stage });
		this.refresh();
		this.screen.setCover(this.song.cover);
	}

	get song() {
		return this.studio.song;
	}

	get timed() {
		return this.screen.timed;
	}

	refresh() {
		this.screen.setLyrics(this.song.lyrics, songEnd(this.song) * STEPS_PER_BAR);
	}

	update(step) {
		const { engine } = this.studio;
		if (this.showingPlaying !== engine.playing) {
			this.showingPlaying = engine.playing;
			this.play.options.icon = engine.playing ? 'stop' : 'play';
			this.play.options.textContent = engine.playing ? 'Stop' : 'Sing';
		}
		if (this.record.options.pressed !== this.studio.recording) this.record.options.pressed = this.studio.recording;

		let hint = this.timed.length ? '' : 'No lyrics yet. Press "Edit lyrics" to write some!';
		if (this.timing) {
			const next = this.timed[this.timing.line];
			hint = next ? `Tap (or press Enter) when "${next.text}" starts` : 'All timed! Press Tap timing to finish.';
		}
		this.screen.update({ step, playing: engine.playing && !engine.countingIn, hint });
	}

	get current() {
		return this.screen.current;
	}

	get previous() {
		return this.screen.previous;
	}

	togglePlay() {
		const { engine } = this.studio;
		if (engine.playing) engine.stop();
		else engine.play(0, { countIn: Boolean(this.song.countIn) });
	}

	toggleRecord() {
		if (!this.studio.recording) {
			this.studio.readySinging();
			this.studio.engine.seek(0);
		}
		this.studio.toggleRecord();
	}

	toggleTiming() {
		const { studio } = this;
		if (this.timing) {
			this.timing = null;
			this.timingButton.options.pressed = false;
			this.tapButton.elem.style.display = 'none';
			studio.engine.stop();
			return;
		}
		if (!this.timed.length) return this.editLyrics();
		studio.checkpoint();
		this.timing = { line: 0 };
		this.timingButton.options.pressed = true;
		this.tapButton.elem.style.display = '';
		studio.engine.play(0, { countIn: Boolean(this.song.countIn) });
	}

	/** Stamps the next line at the beat being heard */
	tap() {
		const { studio } = this;
		if (!this.timing || !studio.engine.playing || studio.engine.countingIn) return;
		const line = this.song.lyrics[this.timing.line];
		if (!line) return;
		line.step = Math.round(studio.engine.currentStep() / 4) * 4;
		this.timing.line++;
		studio.changed();
		this.refresh();
	}

	editLyrics() {
		const { studio } = this;
		new FormDialog({
			header: 'Lyrics',
			saveLabel: 'Save lyrics',
			inputs: [
				{ key: 'text', label: 'One line of the song on each line', InputComponent: Input, tag: 'textarea', height: 10 },
			],
			data: { text: lyricsText(this.song.lyrics) },
			onSave: ({ text }) => {
				studio.change(song => (song.lyrics = parseLyrics(text, song.lyrics)));
				this.refresh();
			},
		});
	}
}
