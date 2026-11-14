import { downloadAudio, getSong } from '../api';
import Engine from '../engine/Engine';
import { songEnd } from '../engine/song';
import { recordingIds } from '../engine/songFile';

/** Plays an album's songs one after another, start to finish, like a record */
export default class AlbumPlayer extends EventTarget {
	index = -1;
	songIds = [];

	constructor() {
		super();
		this.engine = new Engine();
		this.engine.ignoreLoop = true;
		this.engine.addEventListener('ended', () => this.next());
	}

	get playing() {
		return this.index >= 0;
	}

	async playAt(index) {
		this.engine.stop();
		const id = this.songIds[index];
		if (!id) return this.stop();
		this.index = index;
		this.dispatchEvent(new Event('change'));
		const result = await getSong(id);
		if (this.index !== index) return;
		const song = result.body?.song;
		if (result.status !== 'success' || !song?.tracks || !songEnd(song)) return this.next();
		this.engine.setSong(song);
		this.song = result.body;
		this.dispatchEvent(new Event('loaded'));
		await Promise.all(
			recordingIds(song).map(async recording => {
				try {
					await this.engine.loadAudio(recording, await downloadAudio(recording));
				} catch {
					// A missing recording leaves that clip quiet; the rest of the album still plays
				}
			}),
		);
		if (this.index === index) await this.engine.play(0);
	}

	play(songIds, index = 0) {
		this.songIds = songIds;
		return this.playAt(index);
	}

	next() {
		return this.playAt(this.index + 1);
	}

	previous() {
		return this.playAt(Math.max(0, this.index - 1));
	}

	stop() {
		this.engine.stop();
		this.index = -1;
		this.song = null;
		this.dispatchEvent(new Event('change'));
	}

	destroy() {
		this.stop();
		this.engine.close();
	}
}
