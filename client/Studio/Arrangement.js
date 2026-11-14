import {
	Button,
	Component,
	ContextMenu,
	Elem,
	readStorage,
	styled,
	theme,
	writeStorage,
} from '@vanilla-bean/components';

import { LINES, sortPoints } from '../engine/automation';
import { STEPS_PER_BAR } from '../engine/music';
import {
	TRACK_KINDS,
	clipAt,
	nextClip,
	sectionAt,
	sectionSpans,
	createClip,
	createTrack,
	findClip,
	findTrack,
	fits,
	songEnd,
	trimNotes,
	trimStart,
	uid,
} from '../engine/song';

import { takeIndex } from '../engine/takes';
import { isKidMode } from '../kidMode';
import {
	HEADER_WIDTH,
	ROW_HEIGHT,
	RULER_HEIGHT,
	SECTION_HEIGHT,
	css,
	fit,
	holdForMenu,
	pointer,
	roundRect,
} from './canvas';

import { peaks } from './peaks';
import { addSectionAt, arrangeSection, loopSection, removeSection, renameSection } from './sections';
import TrackHeader from './TrackHeader';

const Scroller = styled(
	Component,
	({ colors }) => `
		flex: 1;
		min-height: 0;
		overflow: auto;
		background: ${colors.blackish()};

		& > .grid {
			display: grid;
			grid-template-columns: ${HEADER_WIDTH}px max-content;
			width: max-content;
			min-width: 100%;
		}

		& .corner {
			position: sticky;
			top: 0;
			left: 0;
			z-index: 4;
			height: ${RULER_HEIGHT}px;
			display: flex;
			align-items: center;
			gap: 2px;
			padding-inline: 6px;
			background: ${colors.surface};
			border-bottom: 1px solid ${colors.border};
			border-right: 1px solid ${colors.border};
		}

		& .ruler {
			position: sticky;
			top: 0;
			z-index: 3;
			height: ${RULER_HEIGHT}px;
			background: ${colors.surface};
			border-bottom: 1px solid ${colors.border};
			cursor: pointer;
		}

		& .headers {
			position: sticky;
			left: 0;
			z-index: 2;
			background: ${colors.surface};
			border-right: 1px solid ${colors.border};
		}

		& .lanes {
			position: relative;
		}

		& canvas {
			display: block;
			touch-action: none;
		}

		& .lanes > canvas {
			position: sticky;
			left: ${HEADER_WIDTH}px;
		}

		& .playhead {
			position: absolute;
			top: 0;
			bottom: 0;
			left: 0;
			width: 2px;
			background: ${colors.white};
			pointer-events: none;
			box-shadow: 0 0 6px ${colors.alpha(colors.white, 0.6)};
		}
	`,
);

const EDGE = 10;
const ZOOM_KEY = 'adawable.timelineZoom';
const MIN_BAR = 24;
const MAX_BAR = 416;
const DEFAULT_BAR = 104;

export default class Arrangement extends Component {
	static schema = { studio: {} };

	build() {
		const { studio } = this.options;
		this.studio = studio;
		this.automating = new Map();
		this.barWidth = Math.max(MIN_BAR, Math.min(MAX_BAR, Number(readStorage(ZOOM_KEY, DEFAULT_BAR)) || DEFAULT_BAR));

		this.scroller = new Scroller({ appendTo: this, style: { display: 'flex', flexDirection: 'column' } });
		const grid = new Component({ addClass: 'grid', appendTo: this.scroller });

		const addMenu = new ContextMenu({
			items: [
				...Object.entries(TRACK_KINDS)
					.filter(([kind]) => !isKidMode() || kind !== 'audio')
					.map(([kind, { label }]) => ({
						textContent: `${label} track`,
						onPointerPress: () => this.addTrack(kind),
					})),
				{
					textContent: 'Roll a whole song',
					detail: 'New drums, bass, chords and melody',
					onPointerPress: () => studio.rollWholeSong(),
				},
			],
		});
		const addButton = new Button({
			icon: 'plus',
			textContent: 'Add track',
			size: 'small',
			variant: 'flat',
			onPointerPress: () => addMenu.open({ anchor: addButton }),
		});
		new Component({
			addClass: 'corner',
			appendTo: grid,
			append: [
				addButton,
				new Button({
					icon: 'magnifying-glass-minus',
					variant: 'flat',
					size: 'small',
					tooltip: 'Zoom out (Ctrl+scroll)',
					onPointerPress: () => this.zoomBy(0.5),
				}),
				new Button({
					icon: 'magnifying-glass-plus',
					variant: 'flat',
					size: 'small',
					tooltip: 'Zoom in (Ctrl+scroll)',
					onPointerPress: () => this.zoomBy(2),
				}),
			],
		});

		this.rulerWrap = new Component({ addClass: ['ruler', 'lanes'], appendTo: grid });
		this.rulerCanvas = new Elem({ tag: 'canvas', appendTo: this.rulerWrap });
		this.rulerHead = new Component({ addClass: 'playhead', appendTo: this.rulerWrap });

		this.headers = new Component({ addClass: 'headers', appendTo: grid });

		this.lanesWrap = new Component({ addClass: 'lanes', appendTo: grid });
		this.canvas = new Elem({ tag: 'canvas', appendTo: this.lanesWrap });
		this.playhead = new Component({ addClass: 'playhead', appendTo: this.lanesWrap });

		this.clipMenu = new ContextMenu({ items: [] });
		this.sectionMenu = new ContextMenu({ items: [] });
		this.addCleanup('menus', () => {
			this.sectionMenu.destroy();
			this.clipMenu.destroy();
			addMenu.destroy();
		});

		this.scroller.elem.addEventListener(
			'wheel',
			event => {
				if (!event.ctrlKey && !event.metaKey) return;
				event.preventDefault();
				const x = event.clientX - this.lanesWrap.elem.getBoundingClientRect().left - this.scroller.elem.scrollLeft;
				this.zoomBy(event.deltaY < 0 ? 1.25 : 0.8, Math.max(0, x));
			},
			{ passive: false },
		);

		this.scroller.elem.addEventListener('scroll', () => this.requestDraw());
		const resized = () => this.requestDraw();
		window.addEventListener('resize', resized);
		this.addCleanup('resize', () => window.removeEventListener('resize', resized));

		this.wireLanes();
		this.wireRuler();
		holdForMenu(this.canvas.elem, () => (this.drag = null));
		holdForMenu(this.rulerCanvas.elem);
		this.renderHeaders();
		this.draw();
	}

	/** Zooms the timeline, keeping the bar under `aroundX` (pixels into the lanes) where it was */
	zoomBy(factor, aroundX = 0) {
		const view = this.scroller.elem;
		const bar = (view.scrollLeft + aroundX) / this.barWidth;
		const next = Math.max(MIN_BAR, Math.min(MAX_BAR, Math.round(this.barWidth * factor)));
		if (next === this.barWidth) return;
		this.barWidth = next;
		writeStorage(ZOOM_KEY, next);
		this.draw();
		view.scrollLeft = Math.max(0, bar * next - aroundX);
	}

	get song() {
		return this.studio.song;
	}

	/** Where a pointer is along the whole song: the canvases show only the part in view, offset by the scroll */
	local(canvas, event) {
		const { x, y } = pointer(canvas, event);
		return { x: x + (this.offsetX || 0), y };
	}

	/** Redraws on the next frame, however many times it's asked before then */
	requestDraw() {
		if (this.drawQueued) return;
		this.drawQueued = true;
		requestAnimationFrame(() => {
			this.drawQueued = false;
			this.draw();
		});
	}

	get bars() {
		return Math.max(this.song.bars, songEnd(this.song) + 8, Math.ceil(this.scroller.elem.clientWidth / this.barWidth));
	}

	addTrack(kind) {
		const count = this.song.tracks.filter(track => track.kind === kind).length;
		const name = `${TRACK_KINDS[kind].label}${count ? ` ${count + 1}` : ''}`;
		const track = createTrack({ kind, name });
		this.studio.change(song => song.tracks.push(track), { structure: true });
		this.studio.select({ trackId: track.id });
	}

	renderHeaders() {
		this.headerViews = this.song.tracks.map(
			track => new TrackHeader({ studio: this.studio, track, selected: track.id === this.studio.selection.trackId }),
		);
		this.headers.options.content = this.headerViews;
	}

	meters(levels) {
		this.headerViews?.forEach(header => header.meter(levels.get(header.options.track.id) || 0));
	}

	setPlayhead(step) {
		const x = (step / STEPS_PER_BAR) * this.barWidth;
		this.playhead.elem.style.transform = `translateX(${x}px)`;
		this.rulerHead.elem.style.transform = `translateX(${x}px)`;
	}

	follow(step) {
		const x = (step / STEPS_PER_BAR) * this.barWidth;
		const view = this.scroller.elem;
		const visible = view.clientWidth - HEADER_WIDTH;
		if (x < view.scrollLeft || x > view.scrollLeft + visible - 40) view.scrollLeft = Math.max(0, x - 40);
	}

	draw() {
		const { song } = this;
		const { colors } = theme;
		const width = this.bars * this.barWidth;
		const height = Math.max(ROW_HEIGHT, song.tracks.length * ROW_HEIGHT);

		const view = this.scroller.elem;
		const visible = Math.max(1, Math.min(width, view.clientWidth ? view.clientWidth - HEADER_WIDTH : width));
		this.offsetX = Math.max(0, Math.min(view.scrollLeft, width - visible));
		this.lanesWrap.elem.style.width = `${width}px`;
		this.rulerWrap.elem.style.width = `${width}px`;

		const ruler = fit(this.rulerCanvas.elem, visible, RULER_HEIGHT);
		ruler.translate(-this.offsetX, 0);
		const numbers = RULER_HEIGHT - SECTION_HEIGHT;
		if (song.loop.end > song.loop.start) {
			ruler.fillStyle = css(colors.yellow, song.loop.on ? 0.45 : 0.15);
			ruler.fillRect(
				song.loop.start * this.barWidth,
				SECTION_HEIGHT,
				(song.loop.end - song.loop.start) * this.barWidth,
				numbers,
			);
		}
		ruler.font = '12px sans-serif';
		ruler.textBaseline = 'middle';
		for (let bar = 0; bar < this.bars; bar++) {
			ruler.fillStyle = css(colors.white, 0.35);
			ruler.fillRect(bar * this.barWidth, SECTION_HEIGHT + numbers / 2, 1, numbers / 2);
			ruler.fillStyle = css(colors.white, 0.8);
			const every = Math.ceil(28 / this.barWidth);
			if (bar % every === 0) ruler.fillText(String(bar + 1), bar * this.barWidth + 5, SECTION_HEIGHT + numbers / 2);
		}

		const end = songEnd(song);
		if (end && (song.fadeIn || song.fadeOut)) {
			ruler.strokeStyle = css(colors.teal);
			ruler.lineWidth = 2;
			ruler.beginPath();
			if (song.fadeIn) {
				ruler.moveTo(0, RULER_HEIGHT - 2);
				ruler.lineTo(song.fadeIn * this.barWidth, SECTION_HEIGHT + 2);
			}
			if (song.fadeOut) {
				ruler.moveTo((end - song.fadeOut) * this.barWidth, SECTION_HEIGHT + 2);
				ruler.lineTo(end * this.barWidth, RULER_HEIGHT - 2);
			}
			ruler.stroke();
		}

		const sections = sectionSpans(song);
		ruler.font = 'bold 11px sans-serif';
		for (const section of sections) {
			const x = section.start * this.barWidth + 1;
			const sectionWidth = (section.end - section.start) * this.barWidth - 2;
			roundRect(ruler, x, 2, sectionWidth, SECTION_HEIGHT - 3, 5);
			ruler.fillStyle = css(section.color, 0.75);
			ruler.fill();
			ruler.save();
			ruler.clip();
			ruler.fillStyle = css(colors.white);
			ruler.fillText(section.name, x + 6, SECTION_HEIGHT / 2 + 1);
			ruler.restore();
		}
		if (!sections.length) {
			ruler.fillStyle = css(colors.white, 0.35);
			ruler.font = '11px sans-serif';
			ruler.fillText(
				'Right-click (or hold) here to name a part of the song: Verse, Chorus...',
				6,
				SECTION_HEIGHT / 2 + 1,
			);
		}

		const context = fit(this.canvas.elem, visible, height);
		context.translate(-this.offsetX, 0);
		song.tracks.forEach((track, row) => {
			const y = row * ROW_HEIGHT;
			context.fillStyle = css(colors.white, row % 2 ? 0.015 : 0.035);
			context.fillRect(0, y, width, ROW_HEIGHT);
			if (track.id === this.studio.selection.trackId) {
				context.fillStyle = css(track.color, 0.08);
				context.fillRect(0, y, width, ROW_HEIGHT);
			}
		});

		for (let bar = 0; bar <= this.bars; bar++) {
			for (let beat = 0; beat < 4; beat++) {
				context.fillStyle = css(colors.white, beat ? 0.04 : 0.12);
				context.fillRect(bar * this.barWidth + (beat * this.barWidth) / 4, 0, 1, height);
			}
		}

		if (song.loop.on && song.loop.end > song.loop.start) {
			context.fillStyle = css(colors.yellow, 0.05);
			context.fillRect(song.loop.start * this.barWidth, 0, (song.loop.end - song.loop.start) * this.barWidth, height);
		}

		if (this.hover && !this.drag) {
			const { row, bar } = this.hover;
			context.setLineDash([4, 4]);
			context.strokeStyle = css(colors.white, 0.35);
			context.lineWidth = 1.5;
			roundRect(context, bar * this.barWidth + 3, row * ROW_HEIGHT + 4, this.barWidth - 6, ROW_HEIGHT - 8, 8);
			context.stroke();
			context.setLineDash([]);
			context.fillStyle = css(colors.white, 0.4);
			context.font = '22px sans-serif';
			context.textAlign = 'center';
			context.textBaseline = 'middle';
			context.fillText('+', bar * this.barWidth + this.barWidth / 2, row * ROW_HEIGHT + ROW_HEIGHT / 2);
			context.textAlign = 'start';
		}

		song.tracks.forEach((track, row) => track.clips.forEach(clip => this.drawClip(context, track, clip, row)));
		song.tracks.forEach(
			(track, row) => this.automating.has(track.id) && this.drawAutomation(context, track, row, width),
		);
	}

	/** Shows a track's line for one control, or hides it with null */
	showLine(trackId, key) {
		if (key) this.automating.set(trackId, key);
		else this.automating.delete(trackId);
		this.renderHeaders();
		this.draw();
	}

	pointY(row, value) {
		return row * ROW_HEIGHT + 6 + (1 - value) * (ROW_HEIGHT - 12);
	}

	drawAutomation(context, track, row, width) {
		const { colors } = theme;
		const key = this.automating.get(track.id);
		const line = LINES[key];
		const points = track.automation?.[key] || [];
		context.fillStyle = css(colors.black, 0.45);
		context.fillRect(0, row * ROW_HEIGHT, width, ROW_HEIGHT);
		context.strokeStyle = line.color;
		context.lineWidth = 2;
		context.beginPath();
		const x = step => (step / STEPS_PER_BAR) * this.barWidth;
		if (!points.length) {
			const resting = line.resting(track);
			context.moveTo(0, this.pointY(row, resting));
			context.lineTo(width, this.pointY(row, resting));
		} else {
			context.moveTo(0, this.pointY(row, points[0].value));
			points.forEach(point => context.lineTo(x(point.step), this.pointY(row, point.value)));
			context.lineTo(width, this.pointY(row, points.at(-1).value));
		}
		context.stroke();
		context.fillStyle = line.color;
		for (const point of points) {
			context.beginPath();
			context.arc(x(point.step), this.pointY(row, point.value), 5, 0, Math.PI * 2);
			context.fill();
		}
		context.fillStyle = css(colors.white, 0.75);
		context.font = 'bold 11px sans-serif';
		context.fillText(`${line.label} line`, 8, row * ROW_HEIGHT + 16);
		if (!points.length) {
			context.font = '12px sans-serif';
			context.fillText('Click to add points, drag them, double-click to remove', 8, row * ROW_HEIGHT + ROW_HEIGHT - 10);
		}
	}

	/** The point under the pointer on a track's volume line, if any */
	pointAt(track, row, x, y) {
		return (track.automation?.[this.automating.get(track.id)] || []).find(
			point =>
				Math.abs((point.step / STEPS_PER_BAR) * this.barWidth - x) < 9 &&
				Math.abs(this.pointY(row, point.value) - y) < 9,
		);
	}

	automationDrag(track, row, x, y) {
		const step = Math.max(0, Math.round(((x / this.barWidth) * STEPS_PER_BAR) / 4) * 4);
		const value = Math.max(0, Math.min(1, 1 - (y - row * ROW_HEIGHT - 6) / (ROW_HEIGHT - 12)));
		return { step, value: Math.round(value * 100) / 100 };
	}

	drawClip(context, track, clip, row) {
		const { colors } = theme;
		const x = clip.start * this.barWidth + 1;
		const y = row * ROW_HEIGHT + 3;
		const width = clip.length * this.barWidth - 2;
		const height = ROW_HEIGHT - 6;
		const selected = clip.id === this.studio.selection.clipId;
		const dim = track.mute ? 0.35 : 1;

		context.save();
		context.globalAlpha = dim;
		roundRect(context, x, y, width, height, 8);
		context.fillStyle = css(track.color, 0.85);
		context.fill();
		context.clip();

		context.fillStyle = css(colors.black, 0.25);
		context.fillRect(x, y, width, 18);
		context.fillStyle = css(colors.white, 0.95);
		context.font = 'bold 11px sans-serif';
		context.textBaseline = 'middle';
		const take = takeIndex(clip);
		context.fillText(take >= 0 ? `${track.name} · take ${take + 1} of ${clip.takes.length}` : track.name, x + 7, y + 9);

		const top = y + 22;
		const area = height - 26;
		context.fillStyle = css(colors.black, 0.55);

		if (track.kind === 'audio' && clip.audio) {
			const buffer = this.studio.engine.buffers.get(clip.audio.id);
			if (buffer) {
				const secondsWide = (width / this.barWidth) * this.studio.barSeconds;
				const trim = clip.audio.trim || 0;
				const levels = peaks(clip.audio.id, buffer, Math.ceil(buffer.duration * 60));
				const perPixel = secondsWide / width;
				const middle = top + area / 2;
				const cutIn = clip.cutIn || 0;
				const cutOut = clip.cutOut ?? secondsWide;
				for (let px = 0; px < width; px += 2) {
					const into = px * perPixel;
					const seconds = trim + into;
					if (seconds >= buffer.duration) break;
					if (into < cutIn || into > cutOut) continue;
					const peak = levels[Math.floor((seconds / buffer.duration) * levels.length)] || 0;
					const h = Math.max(1, Math.min(1, peak * 1.6) * area);
					context.fillRect(x + px, middle - h / 2, 1.5, h);
				}
				if (clip.fadeIn || clip.fadeOut) {
					const pixel = seconds => x + seconds / perPixel;
					context.strokeStyle = css(colors.white, 0.7);
					context.lineWidth = 1;
					context.beginPath();
					context.moveTo(pixel(cutIn), top + area);
					context.lineTo(pixel(cutIn + (clip.fadeIn || 0)), top);
					context.lineTo(pixel(cutOut - (clip.fadeOut || 0)), top);
					context.lineTo(pixel(cutOut), top + area);
					context.stroke();
				}
			} else {
				context.fillText('loading...', x + 7, top + area / 2);
			}
		} else if (clip.notes.length) {
			const stepWidth = this.barWidth / STEPS_PER_BAR;
			const pitches = clip.notes.map(note => note.pitch);
			const low = Math.min(...pitches);
			const span = Math.max(track.kind === 'drums' ? 7 : 12, Math.max(...pitches) - low);
			for (const note of clip.notes) {
				const noteY = top + area - ((note.pitch - low) / span) * (area - 4) - 4;
				context.fillRect(x + note.step * stepWidth, noteY, Math.max(2, note.length * stepWidth - 1), 3);
			}
		}

		context.restore();

		const seconds = clip.length * this.studio.barSeconds;
		const fadeIn = clip.fadeIn || 0;
		const fadeOut = clip.crossOut || clip.fadeOut || 0;
		if (fadeIn || fadeOut) {
			const perSecond = width / seconds;
			context.fillStyle = css(colors.black, 0.35);
			if (fadeIn) {
				context.beginPath();
				context.moveTo(x, y);
				context.lineTo(x + Math.min(width, fadeIn * perSecond), y);
				context.lineTo(x, y + height);
				context.fill();
			}
			if (fadeOut) {
				const right = x + width;
				context.beginPath();
				context.moveTo(right, y);
				context.lineTo(right - Math.min(width, (clip.crossOut ? clip.crossOut / 2 : fadeOut) * perSecond), y);
				context.lineTo(right, y + height);
				context.fill();
			}
		}

		if (selected) {
			roundRect(context, x, y, width, height, 8);
			context.strokeStyle = css(colors.white);
			context.lineWidth = 2.5;
			context.stroke();
		}

		context.fillStyle = css(colors.white, 0.5);
		context.fillRect(x + width - 5, y + height / 2 - 8, 2, 16);
	}

	hit(x, y) {
		const row = Math.floor(y / ROW_HEIGHT);
		const track = this.song.tracks[row];
		const bar = x / this.barWidth;
		if (!track) return { row, bar };
		const clip = clipAt(track, Math.floor(bar));
		const edge = clip && x > (clip.start + clip.length) * this.barWidth - EDGE;
		const startEdge = clip && !edge && x < clip.start * this.barWidth + EDGE;
		if (this.automating.has(track.id)) return { row, bar, track };
		return { row, bar, track, clip, edge, startEdge };
	}

	wireLanes() {
		const canvas = this.canvas.elem;
		const studio = this.studio;

		canvas.addEventListener('pointermove', event => {
			const { x, y } = this.local(canvas, event);
			if (this.drag) return this.dragTo(x, y, event);
			const { row, bar, track, clip, edge, startEdge } = this.hit(x, y);
			let cursor = track && track.kind !== 'audio' ? 'copy' : 'default';
			if (clip) cursor = edge || startEdge ? 'ew-resize' : 'grab';
			canvas.style.cursor = cursor;
			const hover = track && !clip && track.kind !== 'audio' ? { row, bar: Math.floor(bar) } : null;
			if (hover?.row !== this.hover?.row || hover?.bar !== this.hover?.bar) {
				this.hover = hover;
				this.draw();
			}
		});

		canvas.addEventListener('pointerleave', () => {
			if (this.hover) {
				this.hover = null;
				this.draw();
			}
		});

		canvas.addEventListener('pointerdown', event => {
			if (event.button !== 0) return;
			const { x, y } = this.local(canvas, event);
			const { bar, track, clip, edge, startEdge, row } = this.hit(x, y);
			if (!track) return studio.select({});

			if (this.automating.has(track.id)) {
				canvas.setPointerCapture(event.pointerId);
				studio.checkpoint();
				const key = this.automating.get(track.id);
				track.automation = { ...track.automation, [key]: [...(track.automation?.[key] || [])] };
				let point = this.pointAt(track, row, x, y);
				if (!point) {
					point = this.automationDrag(track, row, x, y);
					track.automation[key].push(point);
					sortPoints(track.automation[key]);
				}
				this.drag = { mode: 'automation', trackId: track.id, key, row, point, started: true };
				studio.changed();
				return;
			}

			canvas.setPointerCapture(event.pointerId);
			this.hover = null;

			if (clip) {
				studio.select({ trackId: track.id, clipId: clip.id });
				this.drag = {
					mode: (edge && 'resize') || (startEdge && 'start') || 'move',
					clipId: clip.id,
					trackId: track.id,
					grab: bar - clip.start,
					copy: event.altKey,
					startX: x,
					startY: y,
					started: false,
				};
				return;
			}

			if (track.kind === 'audio') return studio.select({ trackId: track.id });

			const start = Math.floor(bar);
			if (!fits(track, start, 1)) return;
			const created = createClip({ start, length: 1 });
			studio.change(() => track.clips.push(created));
			studio.select({ trackId: track.id, clipId: created.id });
			this.drag = { mode: 'resize', clipId: created.id, trackId: track.id, startX: x, startY: y, started: true };
		});

		const end = () => {
			if (!this.drag) return;
			this.drag = null;
			studio.changed();
		};
		canvas.addEventListener('pointerup', end);
		canvas.addEventListener('pointercancel', end);

		canvas.addEventListener('dblclick', event => {
			const { x, y } = this.local(canvas, event);
			const { track, row } = this.hit(x, y);
			if (!track || !this.automating.has(track.id)) return;
			const point = this.pointAt(track, row, x, y);
			if (!point) return;
			const key = this.automating.get(track.id);
			studio.change(() => (track.automation[key] = track.automation[key].filter(each => each !== point)));
		});

		canvas.addEventListener('contextmenu', event => {
			event.preventDefault();
			const { x, y } = this.local(canvas, event);
			const { track, clip, bar } = this.hit(x, y);
			if (!clip) return;
			this.menuBar = Math.round(bar);
			studio.select({ trackId: track.id, clipId: clip.id });
			const hasNext = Boolean(nextClip(track, clip));
			this.clipMenu.options.items = [
				{
					textContent: 'Split here',
					detail: 'At the nearest bar line',
					onPointerPress: () => studio.splitSelected(this.menuBar),
				},
				{ textContent: 'Duplicate', detail: 'Ctrl+D', onPointerPress: () => studio.duplicateSelected() },
				{ heading: 'Fades' },
				{
					textContent: 'Fade in',
					detail: clip.fadeIn ? '✓ over a bar' : 'Over a bar',
					onPointerPress: () => studio.fadeSelected('fadeIn'),
				},
				{
					textContent: 'Fade out',
					detail: clip.fadeOut || clip.crossOut ? '✓ over a bar' : 'Over a bar',
					onPointerPress: () => studio.fadeSelected('fadeOut'),
				},
				...(hasNext
					? [
							{
								textContent: 'Crossfade into the next clip',
								detail: 'Blend the two over half a bar',
								onPointerPress: () => studio.crossfadeSelected(),
							},
						]
					: []),
				...(clip.fadeIn || clip.fadeOut || clip.crossOut
					? [{ textContent: 'No fades', onPointerPress: () => studio.fadeSelected(null) }]
					: []),
				{ heading: '' },
				{ textContent: 'Delete', detail: 'Delete key', onPointerPress: () => studio.deleteSelected() },
			];
			this.clipMenu.open({ x: event.clientX, y: event.clientY });
		});
	}

	dragTo(x, y) {
		const drag = this.drag;
		const { song, studio } = this;
		if (drag.mode === 'automation') {
			const track = findTrack(song, drag.trackId);
			Object.assign(drag.point, this.automationDrag(track, drag.row, x, y));
			sortPoints(track.automation[drag.key]);
			studio.changed();
			return;
		}
		if (!drag.started) {
			if (Math.hypot(x - drag.startX, y - drag.startY) < 4) return;
			studio.checkpoint();
			drag.started = true;
			if (drag.copy) {
				const original = findClip(song, drag.clipId).clip;
				findTrack(song, drag.trackId).clips.push({ ...structuredClone(original), id: uid() });
			}
		}

		const track = findTrack(song, drag.trackId);
		const clip = track?.clips.find(({ id }) => id === drag.clipId);
		if (!clip) return;
		const bar = x / this.barWidth;

		if (drag.mode === 'start') {
			const start = Math.round(bar);
			const end = clip.start + clip.length;
			if (
				start !== clip.start &&
				start < end &&
				fits(track, start, end - start, clip.id) &&
				trimStart(clip, start, studio.barSeconds)
			) {
				studio.changed();
			}
			return;
		}

		if (drag.mode === 'resize') {
			const length = Math.max(1, Math.round(bar - clip.start));
			if (length !== clip.length && fits(track, clip.start, length, clip.id)) {
				clip.length = length;
				if (track.kind !== 'audio') trimNotes(clip);
				studio.changed();
			}
			return;
		}

		const start = Math.max(0, Math.round(bar - drag.grab));
		const target = song.tracks[Math.floor(y / ROW_HEIGHT)];
		let destination = track;
		if (target && target !== track && target.kind === track.kind && fits(target, start, clip.length))
			destination = target;

		if (destination !== track) {
			track.clips.splice(track.clips.indexOf(clip), 1);
			destination.clips.push(clip);
			drag.trackId = destination.id;
			studio.selection.trackId = destination.id;
		}
		if (fits(destination, start, clip.length, clip.id) && start !== clip.start) clip.start = start;
		studio.changed();
	}

	wireRuler() {
		const canvas = this.rulerCanvas.elem;
		const studio = this.studio;
		let press = null;

		canvas.addEventListener('pointerdown', event => {
			if (event.button !== 0) return;
			const { x, y } = this.local(canvas, event);
			if (y < SECTION_HEIGHT) {
				const section = sectionAt(studio.song, x / this.barWidth);
				if (section) studio.engine.seek(section.start * STEPS_PER_BAR);
				return;
			}
			canvas.setPointerCapture(event.pointerId);
			press = { bar: x / this.barWidth, moved: false };
		});

		canvas.addEventListener('dblclick', event => {
			const { x, y } = this.local(canvas, event);
			const section = y < SECTION_HEIGHT && sectionAt(studio.song, x / this.barWidth);
			if (section) loopSection(studio, section.id);
		});

		canvas.addEventListener('contextmenu', event => {
			event.preventDefault();
			const bar = Math.floor(this.local(canvas, event).x / this.barWidth);
			const section = sectionAt(studio.song, bar);
			if (isKidMode()) {
				if (!section) return;
				this.sectionMenu.options.items = [
					{ heading: section.name },
					{ textContent: 'Loop this section', onPointerPress: () => loopSection(studio, section.id) },
					{ textContent: 'Play it twice', onPointerPress: () => arrangeSection(studio, 'duplicate', section.id) },
				];
				this.sectionMenu.open({ x: event.clientX, y: event.clientY });
				return;
			}
			this.sectionMenu.options.items = [
				{ textContent: `Start a section at bar ${bar + 1}`, onPointerPress: () => addSectionAt(studio, bar) },
				...(section
					? [
							{ heading: section.name },
							{ textContent: 'Loop this section', onPointerPress: () => loopSection(studio, section.id) },
							{
								textContent: 'Duplicate',
								detail: 'Plays it again straight after',
								onPointerPress: () => arrangeSection(studio, 'duplicate', section.id),
							},
							{ textContent: 'Move earlier', onPointerPress: () => arrangeSection(studio, 'earlier', section.id) },
							{ textContent: 'Move later', onPointerPress: () => arrangeSection(studio, 'later', section.id) },
							{ textContent: 'Rename', onPointerPress: () => renameSection(studio, section.id) },
							{
								textContent: 'Remove the marker',
								detail: 'The music stays',
								onPointerPress: () => removeSection(studio, section.id),
							},
							{
								textContent: 'Delete with its music',
								detail: 'The song closes up',
								onPointerPress: () => arrangeSection(studio, 'delete', section.id),
							},
						]
					: []),
			];
			this.sectionMenu.open({ x: event.clientX, y: event.clientY });
		});

		canvas.addEventListener('pointermove', event => {
			if (!press) return;
			const bar = this.local(canvas, event).x / this.barWidth;
			const from = Math.floor(Math.min(press.bar, bar));
			const to = Math.ceil(Math.max(press.bar, bar));
			if (!press.moved && Math.abs(bar - press.bar) < 0.15) return;
			if (!press.moved) studio.checkpoint();
			press.moved = true;
			studio.song.loop = { on: true, start: from, end: Math.max(from + 1, to) };
			studio.changed();
		});

		canvas.addEventListener('pointerup', event => {
			if (!press) return;
			if (press.moved) studio.changed();
			else studio.engine.seek(Math.round((this.local(canvas, event).x / this.barWidth) * 4) * 4);
			press = null;
		});
	}
}
