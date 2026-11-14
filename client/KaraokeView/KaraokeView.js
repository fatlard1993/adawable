import {
	Button,
	Component,
	EmptyState,
	FormDialog,
	Link,
	Notify,
	View,
	connectSocket,
	failureReason,
	readStorage,
	styled,
	writeStorage,
} from '@vanilla-bean/components';

import { getAlbum, getSong, uploadAudio } from '../api';
import { encodeWav } from '../engine/wav';
import { STEPS_PER_BAR, stepSeconds } from '../engine/music';
import { songEnd } from '../engine/song';
import { paths } from '../paths';
import { KaraokeScreen } from '../live/KaraokeScreen';

import PhoneMic from './PhoneMic';

const Room = styled(
	View,
	({ colors, space }) => `
		background: radial-gradient(circle at 50% 30%, ${colors.alpha(colors.purple, 0.55)}, ${colors.blackish()} 70%);
		color: ${colors.white};

		& > .top {
			display: flex;
			justify-content: space-between;
			align-items: center;
			padding: ${space.sm} ${space.md} 0;
		}

		& .remote {
			display: flex;
			justify-content: center;
			flex-wrap: wrap;
			gap: ${space.md};
			padding: ${space.md};
		}

		& .remote button {
			font-size: 1.3em;
			padding: ${space.md} ${space.xl};
		}

		& .remote .record[aria-pressed='true'] {
			color: ${colors.red};
		}

		& .remote.away {
			opacity: 0.35;
		}
	`,
);

/** Karaoke on a phone, tablet or TV: it follows whichever computer is playing the song, over the home network */
export default class KaraokeView extends Room {
	build() {
		document.title = 'Karaoke · adawable';
		this.anchor = { step: 0, at: performance.now(), playing: false, bpm: 100, countInBeat: null };
		this.content = new EmptyState({ loading: true, appendTo: this });
		this.addCleanup('karaoke', () => {
			cancelAnimationFrame(this.animation);
			this.socket?.close();
			this.mic?.close();
			clearTimeout(this.watchdog);
			this.pending?.forEach(({ timer }) => clearTimeout(timer));
			this.release();
		});
		this.load();
	}

	get room() {
		return this.options.album ? `album-${this.options.album}` : this.options.id;
	}

	async load() {
		const result = this.options.album ? await getAlbum(this.options.album) : await getSong(this.options.id);
		if (result.status === 'error') {
			this.content.options.loading = false;
			Object.assign(this.content.options, {
				icon: 'triangle-exclamation',
				title: this.options.album ? "Couldn't find this album" : "Couldn't find this song",
				message: failureReason(result),
				action: { textContent: 'Try again', onPointerPress: () => this.load() },
			});
			return;
		}

		this.content.destroy();
		const song = this.options.album ? { cover: result.body.cover } : result.body.song || {};
		document.title = `${result.body.name} · Karaoke`;
		this.anchor.bpm = song.bpm || 100;

		new Component({
			addClass: 'top',
			appendTo: this,
			append: [
				this.options.album
					? new Component()
					: new Link({
							icon: 'drum',
							variant: 'button',
							textContent: 'Pads',
							href: `#${paths.pads(this.options.id)}`,
							tooltip: false,
						}),
				new Button({
					icon: 'expand',
					variant: 'flat',
					tooltip: 'Full screen',
					onPointerPress: () =>
						document.fullscreenElement ? document.exitFullscreen() : this.elem.requestFullscreen?.(),
				}),
			],
		});
		this.buildRemote();
		this.screen = new KaraokeScreen({ appendTo: this });
		this.screen.setLyrics(song.lyrics, songEnd({ tracks: [], ...song }) * STEPS_PER_BAR);
		this.screen.setCover(song.cover);
		this.screen.setTitle(this.options.album ? result.body.name : '');

		this.socket = connectSocket(`/api/live/${this.room}`);
		this.socket.addEventListener('open', () => this.socket.send({ type: 'hello' }));
		this.socket.onMessage(message => this.receive(message));
		this.frame();
	}

	/** Play, stop and record from across the room: pressed here, done by the studio computer */
	buildRemote() {
		const send = action => this.socket?.send({ type: 'command', action });
		const busy = () => this.anchor.playing || this.anchor.countInBeat || this.anchor.albumPlaying;
		this.playButton = new Button({
			icon: 'play',
			textContent: 'Play',
			onPointerPress: () => send(busy() ? 'stop' : 'play'),
		});
		this.recordButton = new Button({
			icon: 'circle',
			addClass: 'record',
			variant: 'flat',
			textContent: 'Record',
			pressed: false,
			onPointerPress: () => (this.mic ? this.recordOnPhone() : send(this.anchor.recording ? 'stop' : 'record')),
		});
		const album = Boolean(this.options.album);
		this.remoteBar = new Component({
			addClass: ['remote', 'away'],
			title: album
				? 'Open the album on the computer to use these'
				: 'Open the song on the studio computer to use these',
			appendTo: this,
			append: album
				? [
						new Button({
							icon: 'backward-step',
							variant: 'flat',
							tooltip: 'Previous song',
							onPointerPress: () => send('previous'),
						}),
						this.playButton,
						new Button({
							icon: 'forward-step',
							variant: 'flat',
							tooltip: 'Next song',
							onPointerPress: () => send('next'),
						}),
					]
				: [
						new Button({
							icon: 'backward-step',
							variant: 'flat',
							tooltip: 'Back to the start',
							onPointerPress: () => send('start'),
						}),
						this.playButton,
						this.recordButton,
						(this.micButton = new Button({
							icon: 'microphone',
							variant: 'flat',
							textContent: 'Sing on this phone',
							pressed: false,
							onPointerPress: () => this.toggleMic(),
						})),
					],
		});
	}

	/** Turns this phone into a microphone for the song, asking who's singing the first time */
	toggleMic() {
		if (this.mic) {
			this.mic.close();
			this.mic = null;
			this.micButton.options.pressed = false;
			this.recordButton.options.textContent = 'Record';
			return;
		}
		new FormDialog({
			header: "Who's singing?",
			saveLabel: 'Use this phone',
			inputs: [{ key: 'singer', label: 'Your name', validate: name => (name.trim() ? null : 'Type your name') }],
			data: { singer: readStorage('adawable.singer', '') },
			onSave: async ({ singer }) => {
				writeStorage('adawable.singer', singer.trim());
				const mic = new PhoneMic();
				try {
					await mic.open();
				} catch (error) {
					return error.message;
				}
				this.mic = mic;
				this.singer = singer.trim();
				this.micButton.options.pressed = true;
				this.recordButton.options.textContent = 'Record my voice';
				return undefined;
			},
		});
	}

	/** Record on this phone: the phone listens while the studio plays from the top of the bar, count-in and all */
	/** Record on this phone: the phone listens while the studio plays from the top of the bar, count-in and all */
	async recordOnPhone() {
		if (this.mic.recording) {
			if (this.anchor.playing || this.anchor.countInBeat !== null)
				return this.socket?.send({ type: 'command', action: 'stop' });
			return this.abandonTake("The song wasn't playing, so nothing was recorded.");
		}
		await this.mic.start();
		this.awake = await navigator.wakeLock?.request('screen').catch(() => null);
		this.recordButton.options.pressed = true;
		this.socket?.send({ type: 'command', action: 'phone-record' });
		clearTimeout(this.watchdog);
		this.watchdog = setTimeout(() => {
			if (this.mic?.recording && this.mic.firstStep === null) {
				this.abandonTake(
					"The studio computer didn't start the song. Tap it once (or open the song there), then try again.",
				);
			}
		}, 8000);
	}

	abandonTake(reason) {
		clearTimeout(this.watchdog);
		this.mic?.stop();
		this.release();
		this.recordButton.options.pressed = false;
		new Notify({ intent: 'warning', content: reason });
	}

	release() {
		this.awake?.release?.();
		this.awake = null;
	}

	async finishPhoneTake() {
		clearTimeout(this.watchdog);
		const take = this.mic.stop();
		this.release();
		this.recordButton.options.pressed = false;
		if (!take) return;
		let id;
		try {
			id = await uploadAudio(encodeWav(take.buffer));
		} catch (error) {
			new Notify({
				intent: 'danger',
				content: `Your take didn't reach the computer: ${error.message}`,
				actions: [{ textContent: 'Try again', onPointerPress: () => this.retryUpload(take) }],
			});
			return;
		}
		this.deliver({
			type: 'phone-take',
			id,
			singer: this.singer,
			zeroOffset: take.zeroOffset,
			duration: take.buffer.duration,
			firstStep: take.firstStep,
		});
	}

	async retryUpload(take) {
		const id = await uploadAudio(encodeWav(take.buffer));
		this.deliver({
			type: 'phone-take',
			id,
			singer: this.singer,
			zeroOffset: take.zeroOffset,
			duration: take.buffer.duration,
			firstStep: take.firstStep,
		});
	}

	/** Hands a take to the studio and waits to hear it landed, asking again a few times before saying it didn't */
	deliver(message) {
		this.pending ??= new Map();
		let tries = 0;
		const ask = () => {
			if (!this.pending.has(message.id)) return;
			if (tries++ >= 4) {
				this.pending.delete(message.id);
				new Notify({
					intent: 'danger',
					content:
						"The studio didn't answer, so your take isn't in the song yet. Open the song on the computer, then send it again.",
					actions: [{ textContent: 'Send again', onPointerPress: () => this.deliver(message) }],
				});
				return;
			}
			this.socket?.send(message);
			this.pending.get(message.id).timer = setTimeout(ask, 3000);
		};
		this.pending.set(message.id, { message });
		ask();
	}

	heardBack({ id, error }) {
		const waiting = this.pending?.get(id);
		if (!waiting) return;
		clearTimeout(waiting.timer);
		this.pending.delete(id);
		if (error) new Notify({ intent: 'warning', content: `The studio couldn't use your take: ${error}` });
		else new Notify({ intent: 'success', content: 'Your take is in the song!' });
	}

	syncRemote() {
		const heard = performance.now() - (this.anchor.at || 0) < 3000 && this.anchor.heard;
		this.remoteBar.elem.classList.toggle('away', !heard);
		const busy = Boolean(this.anchor.playing || this.anchor.countInBeat || this.anchor.albumPlaying);
		if (this.showingBusy !== busy) {
			this.showingBusy = busy;
			this.playButton.options.icon = busy ? 'stop' : 'play';
			this.playButton.options.textContent = busy ? 'Stop' : 'Play';
		}
		const recording = this.mic ? this.mic.recording : Boolean(this.anchor.recording);
		if (this.recordButton.options.pressed !== recording) this.recordButton.options.pressed = recording;
	}

	receive(message) {
		if (message?.type === 'state') {
			const wasPlaying = this.anchor.playing || this.anchor.countInBeat !== null;
			this.anchor = { ...message, at: performance.now(), heard: true };
			if (this.mic?.recording) {
				this.mic.hear(message);
				if (wasPlaying && this.mic.firstStep !== null && !message.playing && message.countInBeat === null)
					this.finishPhoneTake();
			}
		}
		if (message?.type === 'notice') new Notify({ intent: 'warning', content: message.text });
		if (message?.type === 'take-received') this.heardBack(message);
		if (message?.type === 'song') {
			this.anchor.bpm = message.bpm;
			this.screen.setLyrics(message.lyrics, message.endStep);
			this.screen.setCover(message.cover);
			if (message.title !== undefined) this.screen.setTitle(message.title);
		}
	}

	/** Where the song is now: the last message from the studio, carried forward at its tempo */
	step(now = performance.now()) {
		const { step, at, playing, bpm } = this.anchor;
		return playing ? step + (now - at) / 1000 / stepSeconds(bpm) : step;
	}

	frame() {
		this.animation = requestAnimationFrame(() => this.frame());
		this.syncRemote();
		const { playing, countInBeat } = this.anchor;
		this.screen.update({
			step: this.step(),
			playing,
			countInBeat: countInBeat ?? null,
			hint: this.screen.timed.length ? '' : 'Waiting for lyrics...',
		});
	}
}
