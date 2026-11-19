import { Button, Component, EmptyState, Link, Toolbar, View, connectSocket, styled } from '@vanilla-bean/components';

import { DRUM_VOICES } from '../engine/instruments';
import { keyToPitch } from '../engine/keyboard';
import { noteName } from '../engine/music';
import { heldByKeys } from '../heldByKeys';
import { paths } from '../paths';

const HOME_ROW = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k'];

/** What each of the eight pads plays on a track: the kit's drums, or eight notes up the song's scale */
export const padsFor = (track, { key = 0, scale = 'major' } = {}) =>
	HOME_ROW.map((letter, index) => {
		if (track.kind === 'drums') return { pitch: index, label: track.pads?.[index] || DRUM_VOICES[index] };
		const pitch = keyToPitch(letter, { kind: 'synth', scale, root: key, octave: 4 });
		return { pitch, label: noteName(pitch) };
	});

const Room = styled(
	View,
	({ colors, fontSize, space }) => `
		background: ${colors.blackish()};
		user-select: none;
		-webkit-user-select: none;

		& .tracks {
			display: flex;
			flex-wrap: wrap;
			gap: ${space.xs};
			justify-content: center;
			padding: ${space.sm};
		}

		& .grid {
			flex: 1;
			display: grid;
			grid-template-columns: repeat(4, 1fr);
			grid-template-rows: repeat(2, 1fr);
			gap: ${space.sm};
			padding: ${space.sm};
			min-height: 0;
		}

		@media (orientation: portrait) {
			& .grid {
				grid-template-columns: repeat(2, 1fr);
				grid-template-rows: repeat(4, 1fr);
			}
		}

		& .pad {
			border: none;
			border-radius: 18px;
			margin: 0;
			line-height: normal;
			text-align: start;
			white-space: normal;
			filter: none;
			background: var(--pad);
			opacity: 0.75;
			display: flex;
			align-items: flex-end;
			padding: ${space.sm};
			font-weight: bold;
			font-size: ${fontSize.lg};
			color: ${colors.white};
			text-shadow: 0 1px 3px rgb(0 0 0 / 0.6);
			touch-action: none;
			transition: transform 0.05s, opacity 0.05s;
		}

		& .pad.hit {
			opacity: 1;
			transform: scale(0.96);
			box-shadow: 0 0 30px var(--pad);
		}

		& .away {
			text-align: center;
			color: ${colors.yellow};
			padding: ${space.sm};
		}
	`,
);

/** Eight big pads on a phone that play a track of the song on the studio computer, recorded when it's recording */
export default class PadsView extends Room {
	build() {
		document.title = 'Pads · adawable';
		this.player = Math.random().toString(36).slice(2, 8);
		this.held = new Map();

		new Toolbar({
			variant: 'bar',
			heading: 'Pads',
			appendTo: this,
			append: [
				new Link({
					icon: 'arrow-left',
					addClass: 'start',
					variant: 'flat',
					href: `#${paths.karaoke(this.options.id)}`,
					'aria-label': 'Back to the words',
					tooltip: false,
				}),
				(this.playButton = new Button({
					icon: 'play',
					variant: 'flat',
					tooltip: 'Play or stop the song',
					onPointerPress: () => this.send({ type: 'command', action: this.playing ? 'stop' : 'play' }),
				})),
			],
		});
		this.away = new Component({
			addClass: 'away',
			textContent: 'Open the song on the studio computer to play along.',
			appendTo: this,
		});
		this.trackPicker = new Component({ addClass: 'tracks', appendTo: this });
		this.grid = new Component({ addClass: 'grid', appendTo: this, append: new EmptyState({ loading: true }) });
		this.heardAt = 0;
		this.watch = setInterval(() => this.checkStudio(), 1000);

		this.socket = connectSocket(`/api/live/${this.options.id}`);
		this.socket.addEventListener('open', () => this.send({ type: 'hello' }));
		this.socket.onMessage(message => this.receive(message));
		this.addCleanup('pads', () => {
			clearInterval(this.watch);
			this.releaseAll();
			this.socket.close();
		});
	}

	send(message) {
		this.socket?.send(message);
	}

	/** The studio speaks up every second or so; quiet for longer means it closed, and the pads say so */
	checkStudio() {
		const away = performance.now() - this.heardAt > 3500;
		this.away.elem.style.display = away ? '' : 'none';
		if (away && !this.song)
			this.grid.options.content = new EmptyState({
				icon: 'plug',
				title: 'Waiting for the studio',
				message: 'Open this song on the studio computer to play along.',
			});
	}

	receive(message) {
		this.heardAt = performance.now();
		this.away.elem.style.display = 'none';
		if (message?.type === 'state') {
			const playing = message.playing || message.countInBeat !== null;
			if (playing !== this.playing) {
				this.playing = playing;
				this.playButton.options.icon = playing ? 'stop' : 'play';
			}
		}
		if (message?.type !== 'song') return;
		this.song = message;
		const tracks = message.tracks || [];
		if (!tracks.some(track => track.id === this.trackId))
			this.trackId = (tracks.find(track => track.kind === 'drums') || tracks[0])?.id;
		this.showTracks();
		this.showPads();
	}

	showTracks() {
		const tracks = this.song.tracks || [];
		this.trackPicker.options.content = tracks.map(
			track =>
				new Button({
					variant: 'chip',
					textContent: track.name,
					pressed: track.id === this.trackId,
					onPointerPress: () => {
						this.releaseAll();
						this.trackId = track.id;
						this.showTracks();
						this.showPads();
					},
				}),
		);
	}

	showPads() {
		const track = (this.song.tracks || []).find(each => each.id === this.trackId);
		if (!track) {
			this.grid.options.content = new EmptyState({
				icon: 'drum',
				title: 'No instruments in this song yet',
				message: 'Add a drum or synth track in the studio.',
			});
			return;
		}
		this.grid.options.content = padsFor(track, this.song).map(({ pitch, label }) => {
			const pad = new Button({ addClass: 'pad', textContent: label });
			pad.elem.style.setProperty('--pad', track.color);
			const start = (id, velocity) => {
				pad.elem.classList.add('hit');
				// eslint-disable-next-line compat/compat -- optional: phones without it just skip the buzz
				navigator.vibrate?.(8);
				this.held.set(id, { pitch, pad });
				this.send({ type: 'pad', trackId: track.id, pitch, down: true, player: this.player, velocity });
			};
			const end = id => {
				const held = this.held.get(id);
				if (!held) return;
				this.held.delete(id);
				held.pad.elem.classList.remove('hit');
				this.send({ type: 'pad', trackId: track.id, pitch: held.pitch, down: false, player: this.player });
			};
			pad.elem.addEventListener('pointerdown', event => {
				event.preventDefault();
				pad.elem.setPointerCapture?.(event.pointerId);
				start(event.pointerId, event.pressure > 0 && event.pressure !== 0.5 ? Math.max(0.3, event.pressure) : 0.9);
			});
			['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type =>
				pad.elem.addEventListener(type, event => end(event.pointerId)),
			);
			heldByKeys(
				pad,
				() => start(`key:${pitch}`, 0.9),
				() => end(`key:${pitch}`),
			);
			return pad;
		});
	}

	releaseAll() {
		for (const [, { pitch, pad }] of this.held) {
			pad.elem.classList.remove('hit');
			this.send({ type: 'pad', trackId: this.trackId, pitch, down: false, player: this.player });
		}
		this.held.clear();
	}
}
