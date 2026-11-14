import { Button, Component, ContextMenu, Elem, Toolbar, styled, theme } from '@vanilla-bean/components';

import { roleOf, rollDrums, rollMelody } from '../engine/dice';
import { DRUM_VOICES } from '../engine/instruments';
import { quantizeNotes } from '../engine/quantize';
import { STEPS_PER_BAR, isBlackKey, noteName, scalePitches } from '../engine/music';
import { noteAt } from '../engine/song';

import { css, fit, pointer, roundRect } from './canvas';

const LABEL_WIDTH = 86;
const LANE_HEIGHT = 56;
const QUIETEST = 0.1;

const Panel = styled(
	Component,
	({ colors, fontSize, space }) => `
		display: flex;
		flex-direction: column;
		height: 42vh;
		min-height: 220px;
		border-top: 3px solid var(--track-color, ${colors.border});
		background: ${colors.surface};

		& > .editor-bar {
			justify-content: flex-start;
			padding: ${space.xs} ${space.sm};
		}

		& .title {
			font-weight: bold;
			margin-right: auto;
		}

		& .hint {
			font-size: ${fontSize.xs};
			color: ${colors.muted};
		}

		& .scroll {
			flex: 1;
			min-height: 0;
			overflow: auto;
			background: ${colors.blackish()};
		}

		& .grid {
			display: grid;
			grid-template-columns: ${LABEL_WIDTH}px max-content;
			width: max-content;
		}

		& .labels {
			position: sticky;
			left: 0;
			z-index: 1;
		}

		& .notes {
			position: relative;
		}

		& canvas {
			display: block;
			touch-action: none;
		}

		& .loudness {
			display: flex;
			height: ${LANE_HEIGHT}px;
			border-top: 1px solid ${colors.border};
			background: ${colors.blackish()};
			overflow: hidden;
		}

		& .loudness .lane {
			flex: 1;
			overflow: hidden;
			position: relative;
		}

		& .playhead {
			position: absolute;
			top: 0;
			bottom: 0;
			left: 0;
			width: 2px;
			background: ${colors.white};
			pointer-events: none;
			display: none;
		}
	`,
);

const LENGTHS = [
	{ steps: 1, label: '♬', tooltip: 'Tiny notes' },
	{ steps: 2, label: '♪', tooltip: 'Short notes' },
	{ steps: 4, label: '♩', tooltip: 'Medium notes' },
	{ steps: 8, label: '𝅗𝅥', tooltip: 'Long notes' },
];

export default class NoteEditor extends Component {
	static schema = { studio: {} };

	noteLength = 2;

	build() {
		this.studio = this.options.studio;
		this.panel = new Panel({ appendTo: this });

		this.title = new Component({ addClass: 'title' });
		this.lengthButtons = LENGTHS.map(
			({ steps, label, tooltip }) =>
				new Button({
					variant: 'chip',
					textContent: label,
					tooltip,
					pressed: steps === this.noteLength,
					onPointerPress: () => {
						this.noteLength = steps;
						this.lengthButtons.forEach((button, index) => (button.options.pressed = LENGTHS[index].steps === steps));
					},
				}),
		);
		this.lengths = new Component({ style: { display: 'flex', gap: '4px' }, append: this.lengthButtons });
		this.hint = new Component({ addClass: 'hint' });

		new Toolbar({
			addClass: 'editor-bar',
			appendTo: this.panel,
			append: [
				this.title,
				this.hint,
				this.lengths,
				new Button({
					icon: 'dice',
					textContent: 'Roll',
					variant: 'flat',
					tooltip: 'Make up new notes for this clip (undo brings the old ones back)',
					onPointerPress: () => this.roll(),
				}),
				(this.tightenButton = new Button({
					icon: 'bullseye',
					textContent: 'Tighten',
					variant: 'flat',
					tooltip: 'Snap the notes onto the beat',
					onPointerPress: () => this.tightenMenu.open({ anchor: this.tightenButton }),
				})),
				new Button({
					icon: 'eraser',
					variant: 'flat',
					tooltip: 'Clear all notes',
					onPointerPress: () => {
						this.studio.change(() => (this.clip.notes = []));
						this.studio.offerUndo('Cleared the notes');
					},
				}),
				new Button({
					icon: 'xmark',
					variant: 'flat',
					tooltip: 'Close',
					onPointerPress: () => this.studio.select({ trackId: this.track.id }),
				}),
			],
		});

		this.tightenMenu = new ContextMenu({
			items: [
				{ textContent: 'To eighth notes', detail: 'Tight but bouncy', onPointerPress: () => this.tighten(2) },
				{ textContent: 'To beats', detail: 'Every note on a count of four', onPointerPress: () => this.tighten(4) },
			],
		});
		this.addCleanup('tightenMenu', () => this.tightenMenu.destroy());

		this.scroll = new Component({ addClass: 'scroll', appendTo: this.panel });
		const grid = new Component({ addClass: 'grid', appendTo: this.scroll });
		this.labels = new Elem({ tag: 'canvas', addClass: 'labels', appendTo: grid });
		const notes = new Component({ addClass: 'notes', appendTo: grid });
		this.canvas = new Elem({ tag: 'canvas', appendTo: notes });
		this.playhead = new Component({ addClass: 'playhead', appendTo: notes });

		this.loudness = new Component({ addClass: 'loudness', appendTo: this.panel });
		this.laneLabel = new Elem({ tag: 'canvas', appendTo: this.loudness });
		const lane = new Component({ addClass: 'lane', appendTo: this.loudness });
		this.lane = new Elem({ tag: 'canvas', appendTo: lane });
		this.scroll.elem.addEventListener(
			'scroll',
			() => (this.lane.elem.style.transform = `translateX(${-this.scroll.elem.scrollLeft}px)`),
		);

		this.wire();
		this.wireLoudness();
	}

	get drums() {
		return this.track.kind === 'drums';
	}

	get rows() {
		if (this.drums) return DRUM_VOICES.map((_, index) => index);
		return scalePitches(this.studio.song.key, this.studio.song.scale);
	}

	get rowHeight() {
		return this.drums ? 34 : 22;
	}

	get stepWidth() {
		return this.drums ? 34 : 28;
	}

	show(track, clip) {
		const changed = clip.id !== this.clip?.id;
		this.track = track;
		this.clip = clip;
		this.panel.elem.style.setProperty('--track-color', track.color);
		this.title.options.textContent = `${track.name} · bar ${clip.start + 1}${clip.length > 1 ? `-${clip.start + clip.length}` : ''}`;
		this.lengths.elem.style.display = this.drums ? 'none' : 'flex';
		this.hint.options.textContent = this.drums
			? 'Tap squares to make a beat'
			: 'Tap to add a note, drag to stretch it, tap again to remove';
		this.draw();
		if (changed) this.center();
	}

	center() {
		const rows = this.rows;
		const pitches = this.clip.notes.map(note => note.pitch);
		const target = pitches.length ? (Math.max(...pitches) + Math.min(...pitches)) / 2 : 60 + this.studio.song.key;
		let index = rows.findIndex(pitch => pitch <= target);
		if (index < 0) index = 0;
		const view = this.scroll.elem;
		view.scrollTop = Math.max(0, index * this.rowHeight - view.clientHeight / 2);
		view.scrollLeft = 0;
	}

	draw() {
		if (!this.clip) return;
		const { colors } = theme;
		const { rows, rowHeight, stepWidth, clip, track } = this;
		const { key } = this.studio.song;
		const steps = clip.length * STEPS_PER_BAR;
		const width = steps * stepWidth;
		const height = rows.length * rowHeight;

		const labels = fit(this.labels.elem, LABEL_WIDTH, height);
		labels.fillStyle = css(colors.darker(colors.gray));
		labels.fillRect(0, 0, LABEL_WIDTH, height);
		labels.font = `${this.drums ? 13 : 11}px sans-serif`;
		labels.textBaseline = 'middle';
		rows.forEach((pitch, row) => {
			const y = row * rowHeight;
			const black = !this.drums && isBlackKey(pitch);
			labels.fillStyle = css(black ? colors.black : colors.white, black ? 0.5 : 0.08);
			labels.fillRect(0, y + 1, LABEL_WIDTH - 1, rowHeight - 1);
			labels.fillStyle = css(colors.white, !this.drums && pitch % 12 === key ? 1 : 0.7);
			labels.fillText(
				this.drums ? track.pads?.[pitch]?.name || DRUM_VOICES[pitch] : noteName(pitch),
				8,
				y + rowHeight / 2,
			);
		});

		const context = fit(this.canvas.elem, width, height);
		rows.forEach((pitch, row) => {
			const y = row * rowHeight;
			let shade = row % 2 ? 0.02 : 0.04;
			if (!this.drums && isBlackKey(pitch)) shade = 0;
			if (!this.drums && pitch % 12 === key) shade = 0.09;
			context.fillStyle = css(colors.white, shade);
			context.fillRect(0, y, width, rowHeight);
			context.fillStyle = css(colors.black, 0.4);
			context.fillRect(0, y + rowHeight - 1, width, 1);
		});

		for (let step = 0; step <= steps; step++) {
			let alpha = step % 4 === 0 ? 0.13 : 0.04;
			if (step % STEPS_PER_BAR === 0) alpha = 0.3;
			context.fillStyle = css(colors.white, alpha);
			context.fillRect(step * stepWidth, 0, step % STEPS_PER_BAR === 0 ? 2 : 1, height);
		}

		if (this.drums) {
			for (let step = 0; step < steps; step++) {
				rows.forEach((pitch, row) => {
					if (noteAt(clip, step, pitch)) return;
					roundRect(context, step * stepWidth + 4, row * rowHeight + 4, stepWidth - 8, rowHeight - 8, 5);
					context.fillStyle = css(colors.white, step % 4 === 0 ? 0.08 : 0.04);
					context.fill();
				});
			}
		}

		for (const note of clip.notes) {
			const row = rows.indexOf(note.pitch);
			if (row < 0) continue;
			const x = note.step * stepWidth;
			const y = row * rowHeight;
			const inset = this.drums ? 3 : 1;
			roundRect(
				context,
				x + inset,
				y + inset,
				note.length * stepWidth - inset * 2,
				rowHeight - inset * 2,
				this.drums ? 6 : 4,
			);
			context.fillStyle = css(track.color, 0.3 + 0.7 * (note.velocity ?? 0.85));
			context.fill();
			context.strokeStyle = css(colors.white, 0.5);
			context.lineWidth = 1;
			context.stroke();
		}
		this.drawLoudness();
	}

	tighten(grid) {
		const { clip } = this;
		this.studio.change(() => (clip.notes = quantizeNotes(clip.notes, grid, clip.length * STEPS_PER_BAR)));
	}

	roll() {
		const { song } = this.studio;
		const { clip, track } = this;
		this.studio.change(() => {
			clip.notes = this.drums
				? rollDrums(clip.length)
				: rollMelody({ bars: clip.length, key: song.key, scale: song.scale, role: roleOf(track.instrument) });
		});
		this.center();
		if (!this.studio.engine.playing) this.studio.engine.play(clip.start * STEPS_PER_BAR);
	}

	drawLoudness() {
		const { colors } = theme;
		const { clip, track, stepWidth } = this;
		const width = clip.length * STEPS_PER_BAR * stepWidth;

		const label = fit(this.laneLabel.elem, LABEL_WIDTH, LANE_HEIGHT);
		label.fillStyle = css(colors.darker(colors.gray));
		label.fillRect(0, 0, LABEL_WIDTH, LANE_HEIGHT);
		label.fillStyle = css(colors.white, 0.7);
		label.font = '11px sans-serif';
		label.textBaseline = 'middle';
		label.fillText('Loud', 8, 12);
		label.fillText('Soft', 8, LANE_HEIGHT - 10);

		const context = fit(this.lane.elem, width, LANE_HEIGHT);
		for (let step = 0; step <= clip.length * STEPS_PER_BAR; step += 4) {
			context.fillStyle = css(colors.white, step % STEPS_PER_BAR ? 0.05 : 0.15);
			context.fillRect(step * stepWidth, 0, 1, LANE_HEIGHT);
		}
		for (const note of clip.notes) {
			const height = Math.max(3, (note.velocity ?? 0.85) * (LANE_HEIGHT - 6));
			context.fillStyle = css(track.color, 0.85);
			context.fillRect(note.step * stepWidth + stepWidth / 2 - 3, LANE_HEIGHT - height, 6, height);
			context.fillStyle = css(colors.white);
			context.fillRect(note.step * stepWidth + stepWidth / 2 - 5, LANE_HEIGHT - height, 10, 3);
		}
	}

	/** Loudness from a press on the strip: the higher, the louder, never quite silent */
	loudnessAt(event) {
		const { x, y } = pointer(this.lane.elem, event);
		return { step: Math.floor(x / this.stepWidth), velocity: Math.max(QUIETEST, Math.min(1, 1 - y / LANE_HEIGHT)) };
	}

	/** Sets every note starting at a step; dragging across paints a run of them */
	setLoudness(step, velocity) {
		let changed = false;
		for (const note of this.clip.notes) {
			if (note.step === step && note.velocity !== velocity) {
				note.velocity = velocity;
				changed = true;
			}
		}
		return changed;
	}

	wireLoudness() {
		const canvas = this.lane.elem;
		canvas.style.touchAction = 'none';
		let painting = false;
		const paint = event => {
			const { step, velocity } = this.loudnessAt(event);
			if (this.setLoudness(step, velocity)) {
				this.draw();
				this.studio.arrangement.draw();
			}
		};
		canvas.addEventListener('pointerdown', event => {
			if (!this.clip || event.button !== 0) return;
			canvas.setPointerCapture?.(event.pointerId);
			this.studio.checkpoint();
			painting = true;
			paint(event);
		});
		canvas.addEventListener('pointermove', event => painting && paint(event));
		const end = () => {
			if (!painting) return;
			painting = false;
			this.studio.changed();
		};
		canvas.addEventListener('pointerup', end);
		canvas.addEventListener('pointercancel', end);
	}

	setPlayhead(step) {
		if (!this.clip) return;
		const local = step - this.clip.start * STEPS_PER_BAR;
		const inside = local >= 0 && local < this.clip.length * STEPS_PER_BAR;
		this.playhead.elem.style.display = inside ? 'block' : 'none';
		if (inside) this.playhead.elem.style.transform = `translateX(${local * this.stepWidth}px)`;
	}

	cell(event) {
		const { x, y } = pointer(this.canvas.elem, event);
		return { step: Math.floor(x / this.stepWidth), pitch: this.rows[Math.floor(y / this.rowHeight)], x };
	}

	wire() {
		const canvas = this.canvas.elem;
		const studio = this.studio;

		canvas.addEventListener('pointerdown', event => {
			if (event.button !== 0 || !this.clip) return;
			const { step, pitch, x } = this.cell(event);
			if (pitch === undefined || step < 0 || step >= this.clip.length * STEPS_PER_BAR) return;
			canvas.setPointerCapture(event.pointerId);

			const existing = noteAt(this.clip, step, pitch);
			studio.checkpoint();

			if (existing) {
				const edge = !this.drums && x > (existing.step + existing.length) * this.stepWidth - 8;
				this.drag = {
					note: existing,
					mode: edge ? 'resize' : 'move',
					grabStep: step - existing.step,
					moved: false,
					pitch,
				};
				return;
			}

			const note = {
				step,
				pitch,
				length: this.drums ? 1 : Math.min(this.noteLength, this.clip.length * STEPS_PER_BAR - step),
				velocity: 0.85,
			};
			this.clip.notes.push(note);
			studio.engine.preview(this.track.id, pitch);
			studio.changed();
			this.drag = this.drums
				? { paint: true, seen: new Set([`${step}:${pitch}`]) }
				: { note, mode: 'resize', fresh: true, moved: true };
		});

		canvas.addEventListener('pointermove', event => {
			const { step, pitch, x } = this.cell(event);
			if (!this.drag) {
				const hover = this.clip && pitch !== undefined && noteAt(this.clip, step, pitch);
				let cursor = hover ? 'grab' : 'pointer';
				if (hover && !this.drums && x > (hover.step + hover.length) * this.stepWidth - 8) cursor = 'ew-resize';
				canvas.style.cursor = cursor;
				return;
			}

			const drag = this.drag;
			const steps = this.clip.length * STEPS_PER_BAR;

			if (drag.paint) {
				const id = `${step}:${pitch}`;
				if (pitch === undefined || step < 0 || step >= steps || drag.seen.has(id) || noteAt(this.clip, step, pitch))
					return;
				drag.seen.add(id);
				this.clip.notes.push({ step, pitch, length: 1, velocity: 0.85 });
				studio.engine.preview(this.track.id, pitch);
				studio.changed();
				return;
			}

			const { note } = drag;
			if (drag.mode === 'resize') {
				const length = Math.max(1, Math.min(steps - note.step, step - note.step + 1));
				if (length !== note.length) {
					note.length = length;
					drag.moved = true;
					studio.changed();
				}
				return;
			}

			const start = Math.max(0, Math.min(steps - note.length, step - drag.grabStep));
			const target = pitch ?? note.pitch;
			if (start !== note.step || target !== note.pitch) {
				if (target !== note.pitch) studio.engine.preview(this.track.id, target);
				note.step = start;
				note.pitch = target;
				drag.moved = true;
				studio.changed();
			}
		});

		const end = () => {
			const drag = this.drag;
			if (!drag) return;
			this.drag = null;
			if (drag.note && !drag.moved) this.clip.notes.splice(this.clip.notes.indexOf(drag.note), 1);
			studio.changed();
		};
		canvas.addEventListener('pointerup', end);
		canvas.addEventListener('pointercancel', end);
	}
}
