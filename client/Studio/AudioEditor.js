import { Button, Component, Elem, Toolbar, styled, theme } from '@vanilla-bean/components';

import { STEPS_PER_BAR, stepSeconds } from '../engine/music';
import { takeIndex } from '../engine/takes';

import { css, fit, pointer } from './canvas';

const HEIGHT = 180;
const GRAB = 8;
const FADE_HANDLE = 14;
const MIN_CUT = 0.01;
const MAX_ZOOM = 4000;

const Panel = styled(
	Component,
	({ colors, fontSize, space }) => `
		display: flex;
		flex-direction: column;
		border-top: 3px solid var(--track-color, ${colors.border});
		background: ${colors.surface};

		& > .editor-bar {
			justify-content: flex-start;
			padding: ${space.xs} ${space.sm};
		}

		& .title {
			font-weight: bold;
		}

		& .hint {
			font-size: ${fontSize.xs};
			color: ${colors.muted};
			margin-right: auto;
		}

		& .group {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: ${space.xs};
		}

		& .scroll {
			position: relative;
			overflow-x: auto;
			overflow-y: hidden;
			height: ${HEIGHT + 14}px;
			background: ${colors.blackish()};
		}

		& .spacer {
			height: 1px;
		}

		& canvas {
			position: sticky;
			left: 0;
			top: 0;
			display: block;
			touch-action: none;
		}

		& .playhead {
			position: absolute;
			top: 0;
			height: ${HEIGHT}px;
			left: 0;
			width: 2px;
			background: ${colors.white};
			pointer-events: none;
			display: none;
		}
	`,
);

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/**
 * A recording up close: the whole take drawn at any zoom, the clip's window over it, and handles to cut its start and
 * end, shape its fades, and slide the sound against the beat
 */
export default class AudioEditor extends Component {
	static schema = { studio: {} };

	zoom = 100;

	build() {
		this.studio = this.options.studio;
		this.panel = new Panel({ appendTo: this });
		this.title = new Component({ addClass: 'title' });
		this.takes = new Component({ addClass: 'group' });

		new Toolbar({
			addClass: 'editor-bar',
			appendTo: this.panel,
			append: [
				this.title,
				new Component({
					addClass: 'hint',
					textContent:
						'Drag the white edges to cut, the corner squares to fade, the sound to slide it. Shift snaps to the beat.',
				}),
				this.takes,
				new Component({
					addClass: 'group',
					append: [
						new Button({
							icon: 'magnifying-glass-minus',
							variant: 'flat',
							tooltip: 'Zoom out',
							onPointerPress: () => this.zoomBy(0.5),
						}),
						new Button({
							icon: 'magnifying-glass-plus',
							variant: 'flat',
							tooltip: 'Zoom in',
							onPointerPress: () => this.zoomBy(2),
						}),
						new Button({
							icon: 'expand',
							variant: 'flat',
							tooltip: 'Fit the clip',
							onPointerPress: () => this.fitClip(),
						}),
						new Button({
							textContent: 'Reset cuts and fades',
							size: 'small',
							variant: 'flat',
							onPointerPress: () => this.resetCut(),
						}),
						new Button({
							icon: 'xmark',
							variant: 'flat',
							tooltip: 'Close',
							onPointerPress: () => this.studio.select({ trackId: this.track.id }),
						}),
					],
				}),
			],
		});

		this.scroll = new Component({ addClass: 'scroll', appendTo: this.panel });
		this.canvas = new Elem({ tag: 'canvas', appendTo: this.scroll });
		this.spacer = new Component({ addClass: 'spacer', appendTo: this.scroll });
		this.playhead = new Component({ addClass: 'playhead', appendTo: this.scroll });

		this.scroll.elem.addEventListener('scroll', () => this.draw());
		this.wire();
	}

	get buffer() {
		return this.clip?.audio && this.studio.engine.buffers.get(this.clip.audio.id);
	}

	get clipSeconds() {
		return this.clip.length * STEPS_PER_BAR * stepSeconds(this.studio.song.bpm);
	}

	/** The clip's sound in recording time: the window the clip covers and the cut inside it */
	get spans() {
		const trim = this.clip.audio.trim || 0;
		const clipSeconds = this.clipSeconds;
		const cutIn = clamp(this.clip.cutIn || 0, 0, clipSeconds);
		const cutOut = clamp(this.clip.cutOut ?? clipSeconds, cutIn, clipSeconds);
		return { trim, clipSeconds, cutIn, cutOut, from: trim + cutIn, to: trim + cutOut };
	}

	show(track, clip) {
		const changed = clip.id !== this.clip?.id;
		this.track = track;
		this.clip = clip;
		this.panel.elem.style.setProperty('--track-color', track.color);
		this.title.options.textContent = `${track.name} · bar ${clip.start + 1}`;

		const current = takeIndex(clip);
		this.takes.options.content =
			clip.takes?.length > 1
				? clip.takes.map(
						(take, index) =>
							new Button({
								variant: 'chip',
								textContent: `Take ${index + 1}`,
								pressed: index === current,
								onPointerPress: () => this.pickTake(index),
							}),
					)
				: [];

		if (changed) requestAnimationFrame(() => this.fitClip());
		else this.draw();
	}

	toX(seconds) {
		return seconds * this.zoom - this.scroll.elem.scrollLeft;
	}

	toSeconds(x) {
		return (x + this.scroll.elem.scrollLeft) / this.zoom;
	}

	fitClip() {
		if (!this.buffer) return this.draw();
		const width = this.scroll.elem.clientWidth || 800;
		this.zoom = clamp(width / (this.clipSeconds * 1.15), width / this.buffer.duration, MAX_ZOOM);
		this.layout();
		this.scroll.elem.scrollLeft = Math.max(0, (this.spans.trim - this.clipSeconds * 0.075) * this.zoom);
		this.draw();
	}

	zoomBy(factor, aroundX = (this.scroll.elem.clientWidth || 800) / 2) {
		if (!this.buffer) return;
		const width = this.scroll.elem.clientWidth || 800;
		const seconds = this.toSeconds(aroundX);
		this.zoom = clamp(this.zoom * factor, width / this.buffer.duration, MAX_ZOOM);
		this.layout();
		this.scroll.elem.scrollLeft = Math.max(0, seconds * this.zoom - aroundX);
		this.draw();
	}

	layout() {
		this.spacer.elem.style.width = `${Math.ceil(this.buffer.duration * this.zoom)}px`;
	}

	draw() {
		if (!this.clip) return;
		const { colors } = theme;
		const width = this.scroll.elem.clientWidth || 800;
		const context = fit(this.canvas.elem, width, HEIGHT);
		context.fillStyle = css(colors.black, 0.3);
		context.fillRect(0, 0, width, HEIGHT);

		const buffer = this.buffer;
		if (!buffer) {
			context.fillStyle = css(colors.white, 0.6);
			context.font = '14px sans-serif';
			context.fillText('Loading the recording...', 16, HEIGHT / 2);
			return;
		}
		this.layout();

		const { trim, clipSeconds, from, to } = this.spans;
		const beat = stepSeconds(this.studio.song.bpm) * 4;

		context.fillStyle = css(colors.white, 0.04);
		context.fillRect(this.toX(trim), 0, clipSeconds * this.zoom, HEIGHT);

		const firstBeat = Math.floor((this.toSeconds(0) - trim) / beat);
		const lastBeat = Math.ceil((this.toSeconds(width) - trim) / beat);
		if (lastBeat - firstBeat < width / 3) {
			for (let count = firstBeat; count <= lastBeat; count++) {
				const x = this.toX(trim + count * beat);
				context.fillStyle = css(colors.white, count % 4 === 0 ? 0.25 : 0.08);
				context.fillRect(x, 0, 1, HEIGHT);
			}
		}

		const data = buffer.getChannelData(0);
		const rate = buffer.sampleRate;
		const middle = HEIGHT / 2;
		for (let x = 0; x < width; x++) {
			const start = this.toSeconds(x);
			if (start < 0 || start >= buffer.duration) continue;
			const first = Math.floor(start * rate);
			const last = Math.min(data.length, Math.floor(this.toSeconds(x + 1) * rate) + 1);
			let low = 0;
			let high = 0;
			for (let index = first; index < last; index++) {
				if (data[index] < low) low = data[index];
				else if (data[index] > high) high = data[index];
			}
			let color = css(colors.white, 0.18);
			if (start >= trim && start < trim + clipSeconds) color = css(colors.white, 0.35);
			if (start >= from && start < to) color = css(this.track.color);
			context.fillStyle = color;
			context.fillRect(x, middle - high * middle * 0.95, 1, Math.max(1, (high - low) * middle * 0.95));
		}

		const fadeIn = this.clip.fadeIn || 0;
		const fadeOut = this.clip.fadeOut || 0;
		context.strokeStyle = css(colors.white, 0.9);
		context.lineWidth = 1.5;
		context.beginPath();
		context.moveTo(this.toX(from), HEIGHT);
		context.lineTo(this.toX(from + fadeIn), 0);
		context.lineTo(this.toX(to - fadeOut), 0);
		context.lineTo(this.toX(to), HEIGHT);
		context.stroke();

		context.fillStyle = css(colors.white);
		for (const x of [this.toX(from), this.toX(to)]) context.fillRect(x - 1.5, 0, 3, HEIGHT);
		for (const x of [this.toX(from + fadeIn), this.toX(to - fadeOut)])
			context.fillRect(x - FADE_HANDLE / 2, 0, FADE_HANDLE, FADE_HANDLE);
	}

	setPlayhead(step) {
		if (!this.clip || !this.buffer || this.elem.style.display === 'none') return;
		const into = (step - this.clip.start * STEPS_PER_BAR) * stepSeconds(this.studio.song.bpm);
		const inside = into >= 0 && into < this.clipSeconds && this.studio.engine.playing;
		this.playhead.elem.style.display = inside ? 'block' : 'none';
		if (inside) this.playhead.elem.style.transform = `translateX(${(this.spans.trim + into) * this.zoom}px)`;
	}

	grab(x, y) {
		const { from, to, trim, clipSeconds } = this.spans;
		const near = seconds => Math.abs(this.toX(seconds) - x) <= GRAB;
		if (y <= FADE_HANDLE + 4 && near(from + (this.clip.fadeIn || 0))) return 'fadeIn';
		if (y <= FADE_HANDLE + 4 && near(to - (this.clip.fadeOut || 0))) return 'fadeOut';
		if (near(from)) return 'in';
		if (near(to)) return 'out';
		const seconds = this.toSeconds(x);
		if (seconds >= trim && seconds <= trim + clipSeconds) return 'slip';
		return null;
	}

	snap(seconds, event) {
		if (!event.shiftKey) return seconds;
		const beat = stepSeconds(this.studio.song.bpm) * 4;
		const { trim } = this.spans;
		return trim + Math.round((seconds - trim) / beat) * beat;
	}

	wire() {
		const canvas = this.canvas.elem;

		canvas.addEventListener(
			'wheel',
			event => {
				if (!event.ctrlKey && !event.metaKey) return;
				event.preventDefault();
				this.zoomBy(event.deltaY < 0 ? 1.25 : 0.8, pointer(canvas, event).x);
			},
			{ passive: false },
		);

		canvas.addEventListener('pointermove', event => {
			const { x, y } = pointer(canvas, event);
			if (!this.drag) {
				const mode = this.clip && this.buffer && this.grab(x, y);
				canvas.style.cursor =
					{ in: 'ew-resize', out: 'ew-resize', fadeIn: 'col-resize', fadeOut: 'col-resize', slip: 'grab' }[mode] ||
					'default';
				return;
			}
			this.dragTo(x, event);
		});

		canvas.addEventListener('pointerdown', event => {
			if (event.button !== 0 || !this.buffer) return;
			const { x, y } = pointer(canvas, event);
			const mode = this.grab(x, y);
			if (!mode) return;
			canvas.setPointerCapture(event.pointerId);
			this.drag = { mode, startX: x, trim: this.spans.trim, started: false };
		});

		const end = () => {
			if (!this.drag) return;
			const { started } = this.drag;
			this.drag = null;
			if (started) this.studio.changed();
		};
		canvas.addEventListener('pointerup', end);
		canvas.addEventListener('pointercancel', end);
	}

	dragTo(x, event) {
		const drag = this.drag;
		const { clip, studio } = this;
		if (!drag.started) {
			if (Math.abs(x - drag.startX) < 2) return;
			studio.checkpoint();
			drag.started = true;
		}

		const { trim, clipSeconds, cutIn, cutOut } = this.spans;
		const seconds = this.snap(this.toSeconds(x), event);
		const fadeIn = clip.fadeIn || 0;
		const fadeOut = clip.fadeOut || 0;

		if (drag.mode === 'in') clip.cutIn = clamp(seconds - trim, 0, cutOut - MIN_CUT - fadeOut);
		else if (drag.mode === 'out') {
			const value = clamp(seconds - trim, cutIn + MIN_CUT + fadeIn, clipSeconds);
			if (value >= clipSeconds - 0.001) delete clip.cutOut;
			else clip.cutOut = value;
		} else if (drag.mode === 'fadeIn') clip.fadeIn = clamp(seconds - (trim + cutIn), 0, cutOut - cutIn - fadeOut);
		else if (drag.mode === 'fadeOut') clip.fadeOut = clamp(trim + cutOut - seconds, 0, cutOut - cutIn - fadeIn);
		else if (drag.mode === 'slip') {
			let next = Math.max(0, drag.trim - (x - drag.startX) / this.zoom);
			if (event.shiftKey) {
				const beat = stepSeconds(studio.song.bpm) * 4;
				next = Math.max(0, drag.trim + Math.round((next - drag.trim) / beat) * beat);
			}
			this.setTrim(next);
		}

		studio.changed();
	}

	setTrim(trim) {
		const { clip } = this;
		const index = takeIndex(clip);
		clip.audio = { ...clip.audio, trim };
		if (index >= 0) clip.takes[index] = { ...clip.takes[index], trim };
	}

	pickTake(index) {
		const { studio, clip } = this;
		studio.change(() => (clip.audio = { ...clip.takes[index] }));
		const { engine } = studio;
		if (engine.playing) engine.seek(engine.currentStep());
		else engine.play(clip.start * STEPS_PER_BAR);
	}

	resetCut() {
		const { clip } = this;
		this.studio.change(() => {
			delete clip.cutIn;
			delete clip.cutOut;
			delete clip.fadeIn;
			delete clip.fadeOut;
			delete clip.crossOut;
		});
	}
}
