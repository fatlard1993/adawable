import { Component, Elem, styled } from '@vanilla-bean/components';

import { renderCover } from '../Cover/render';
import { lyricAt, timedLines } from '../engine/lyrics';

const Screen = styled(
	Component,
	({ colors, fontSize, space }) => `
		flex: 1;
		display: flex;
		flex-direction: column;
		min-height: 0;
		position: relative;

		& .lines {
			flex: 1;
			display: flex;
			flex-direction: column;
			justify-content: center;
			align-items: center;
			gap: ${space.lg};
			padding: 0 ${space.xl};
			text-align: center;
		}

		& .previous,
		& .next {
			font-size: clamp(18px, 3.5vw, 40px);
			opacity: 0.45;
		}

		& .current {
			font-size: clamp(32px, 7vw, 96px);
			font-weight: bold;
			line-height: 1.15;
			background: linear-gradient(90deg, ${colors.yellow} var(--sung, 0%), ${colors.white} var(--sung, 0%));
			-webkit-background-clip: text;
			background-clip: text;
			color: transparent;
		}

		& .beats {
			display: flex;
			justify-content: center;
			gap: ${space.lg};
			padding: ${space.xl};
		}

		& .beat {
			width: 22px;
			height: 22px;
			border-radius: 50%;
			background: ${colors.alpha(colors.white, 0.2)};
			transition: transform 0.08s, background 0.08s;
		}

		& .beat.on {
			background: ${colors.yellow};
			transform: scale(1.5);
		}

		& .hint {
			text-align: center;
			color: ${colors.yellow};
			font-weight: bold;
			font-size: ${fontSize.lg};
		}

		& .title {
			position: absolute;
			top: ${space.md};
			left: 0;
			right: 0;
			text-align: center;
			font-size: ${fontSize.lg};
			opacity: 0.7;
			pointer-events: none;
		}

		& .cover {
			position: absolute;
			top: ${space.md};
			left: ${space.md};
			width: min(22vh, 22vw);
			height: min(22vh, 22vw);
			border-radius: 12px;
			box-shadow: 0 8px 30px ${colors.alpha(colors.black, 0.5)};
			display: none;
		}

		& .cover.showing {
			display: block;
		}

		& .count {
			position: absolute;
			inset: 0;
			display: none;
			align-items: center;
			justify-content: center;
			font-size: min(40vh, 40vw);
			font-weight: bold;
			text-shadow: 0 0 40px ${colors.alpha(colors.red, 0.8)};
			pointer-events: none;
		}

		& .count.showing {
			display: flex;
		}
	`,
);

/** The words and the beat, shared by the karaoke overlay and a screen across the room */
export class KaraokeScreen extends Component {
	build() {
		const screen = new Screen({ appendTo: this, style: { height: '100%' } });
		this.elem.style.cssText = 'flex: 1; display: flex; flex-direction: column; min-height: 0;';
		this.hint = new Component({ addClass: 'hint' });
		this.previous = new Component({ addClass: 'previous' });
		this.current = new Component({ addClass: 'current' });
		this.next = new Component({ addClass: 'next' });
		new Component({ addClass: 'lines', appendTo: screen, append: [this.hint, this.previous, this.current, this.next] });
		this.dots = Array.from({ length: 4 }, () => new Component({ addClass: 'beat' }));
		new Component({ addClass: 'beats', appendTo: screen, append: this.dots });
		this.title = new Component({ addClass: 'title', appendTo: screen });
		this.cover = new Elem({
			tag: 'canvas',
			addClass: 'cover',
			role: 'img',
			'aria-label': 'Song cover',
			appendTo: screen,
		});
		this.count = new Component({ addClass: 'count', appendTo: screen });
		this.timed = [];
	}

	setTitle(text = '') {
		this.title.options.textContent = text;
	}

	setCover(cover) {
		this.cover.elem.classList.toggle('showing', Boolean(cover));
		if (cover) renderCover(this.cover.elem, cover, 260);
	}

	setLyrics(lines, endStep) {
		this.timed = timedLines(lines, endStep);
		this.shown = null;
		if (!this.timed.length) {
			this.previous.options.textContent = '';
			this.current.options.textContent = '';
			this.next.options.textContent = '';
		}
	}

	update({ step, playing, countInBeat = null, hint = '' }) {
		const beat = playing && countInBeat === null ? Math.floor(step / 4) % 4 : -1;
		this.dots.forEach((dot, index) => dot.elem.classList.toggle('on', index === beat));
		if (this.hint.options.textContent !== hint) this.hint.options.textContent = hint;
		this.count.elem.classList.toggle('showing', countInBeat !== null);
		if (countInBeat !== null) this.count.elem.textContent = countInBeat;
		if (!this.timed.length) return;

		const { index, progress } = lyricAt(this.timed, step);
		if (this.shown !== index) {
			this.shown = index;
			this.previous.options.textContent = this.timed[index - 1]?.text ?? '';
			this.current.options.textContent = this.timed[index]?.text ?? '♪';
			this.next.options.textContent = index < 0 ? this.timed[0].text : (this.timed[index + 1]?.text ?? '');
		}
		this.current.elem.style.setProperty('--sung', `${Math.round((index < 0 ? 0 : progress) * 100)}%`);
	}
}
