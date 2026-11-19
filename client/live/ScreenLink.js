import { Notify, connectSocket } from '@vanilla-bean/components';

const PLAYING_EVERY = 100;
const RESTING_EVERY = 1000;

/**
 * The studio's or album's side of the room phones and tablets join. A newcomer says hello and hears the song and
 * where playback is; after that playback is shared ten times a second while playing, once a second while resting.
 * Everything else a phone sends goes to `onMessage`.
 */
export default class ScreenLink {
	constructor(room, { song, state, onMessage }) {
		this.song = song;
		this.state = state;
		this.socket = connectSocket(`/api/live/${room}`);
		this.socket.onMessage(message => {
			if (message?.type === 'hello') {
				this.shareSong();
				this.shareState(true);
			} else onMessage?.(message);
		});
	}

	send(message) {
		this.socket?.send(message);
	}

	shareSong() {
		this.send({ type: 'song', ...this.song() });
	}

	shareState(now = false) {
		const state = this.state();
		const time = performance.now();
		if (!now && time - (this.sharedAt || 0) < (state.playing ? PLAYING_EVERY : RESTING_EVERY)) return;
		this.sharedAt = time;
		this.send({ type: 'state', ...state });
	}

	close() {
		this.socket?.close();
	}
}

/**
 * Browsers make no sound until the page has been tapped. A press from a phone can't count as that tap, so when the
 * computer is still waiting, both screens say what to do instead of failing quietly.
 */
export const soundReady = async (engine, link) => {
	await engine.resume().catch(() => {});
	if (engine.context.state === 'running') return true;
	const text = 'Tap the computer once, then try again: browsers wait for a tap before playing sound';
	new Notify({ intent: 'warning', content: text, anchor: false });
	link?.send({ type: 'notice', text });
	return false;
};
