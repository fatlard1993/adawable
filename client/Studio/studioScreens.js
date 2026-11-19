import { Notify } from '@vanilla-bean/components';
import { downloadAudio, isRecordingId } from '../api';
import { STEPS_PER_BAR } from '../engine/music';
import { looping } from '../engine/schedule';
import { createClip, createTrack, findTrack, fits, songEnd } from '../engine/song';
import { placeTake } from '../engine/takes';
import ScreenLink, { soundReady } from '../live/ScreenLink';

/** Phones, tablets and TVs: the room they join, their presses, pads and takes */
export default {
	/** Phones and tablets showing the karaoke hear where the song is and what its words are */
	connectScreens() {
		this.screens = new ScreenLink(this.record.id, {
			song: () => ({
				lyrics: this.song.lyrics || [],
				bpm: this.song.bpm,
				endStep: songEnd(this.song) * STEPS_PER_BAR,
				cover: this.song.cover,
				key: this.song.key,
				scale: this.song.scale,
				tracks: this.song.tracks
					.filter(track => track.kind !== 'audio')
					.map(({ id, name, kind, color, pads }) => ({
						id,
						name,
						kind,
						color,
						pads: Object.fromEntries(Object.entries(pads || {}).map(([voice, pad]) => [voice, pad?.name])),
					})),
			}),
			state: () => ({
				playing: this.engine.playing && !this.engine.countingIn,
				step: this.engine.currentStep(),
				bpm: this.song.bpm,
				countInBeat: this.engine.countInBeat(),
				recording: this.recording,
			}),
			onMessage: message => {
				if (message?.type === 'command') this.remote(message.action);
				if (message?.type === 'phone-take') this.addPhoneTake(message);
				if (message?.type === 'pad') this.phonePad(message);
			},
		});
	},

	shareSong() {
		this.screens?.shareSong();
	},

	shareState(now = false) {
		this.screens?.shareState(now);
	},

	/** A press on another screen: the same as pressing it here */
	async remote(action) {
		const { engine } = this;
		if (action === 'stop') return engine.stop();
		if (action === 'start') return engine.seek(0);
		if (!(await soundReady(engine, this.screens))) return;
		if (action === 'play') {
			if (this.karaoke) this.karaoke.togglePlay();
			else if (!engine.playing) engine.play();
		}
		if (action === 'record') {
			if (this.karaoke) this.karaoke.toggleRecord();
			else this.toggleRecord();
		}
		if (action === 'phone-record') {
			const { loop } = this.song;
			let start = Math.floor(engine.currentStep() / STEPS_PER_BAR) * STEPS_PER_BAR;
			if (this.karaoke) start = 0;
			else if (looping(loop)) start = loop.start * STEPS_PER_BAR;
			engine.play(start, { countIn: Boolean(this.song.countIn) });
		}
	},

	/** A pad tapped on a phone: played on that track like a key here, and recorded when recording */
	phonePad({ trackId, pitch, down, player = 'phone', velocity = 0.9 }) {
		const key = `pad:${player}:${trackId}:${pitch}`;
		if (!down) {
			if (this.heldNotes.has(key)) this.endNote(key);
			return;
		}
		const track = findTrack(this.song, trackId);
		const highest = track?.kind === 'drums' ? 7 : 127;
		if (!track || track.kind === 'audio' || !Number.isInteger(pitch) || pitch < 0 || pitch > highest) return;
		this.engine.resume();
		this.startNote(key, track, pitch, Number.isFinite(velocity) ? Math.max(0.1, Math.min(1, velocity)) : 0.9);
	},

	/**
	 * A take sung into a phone: onto that singer's own track, lined up with where they came in. The phone hears back
	 * either way, so it never says a take landed when it didn't; a take that already landed is only acknowledged.
	 */
	async addPhoneTake({ id, singer, zeroOffset, duration, firstStep }) {
		const answer = error => this.screens?.send({ type: 'take-received', id, ...(error && { error }) });
		const name = `🎤 ${String(singer || 'Phone').slice(0, 40)}`;
		if (!isRecordingId(id)) return answer('That take had no recording with it');
		if (this.song.tracks.some(track => track.clips.some(clip => clip.audio?.id === id))) return answer();

		const placed = placeTake({ zeroOffset, duration, firstStep, barSeconds: this.barSeconds });
		if (!placed) return answer("That take didn't line up with the song");
		try {
			await this.engine.loadAudio(id, await downloadAudio(id));
		} catch (error) {
			this.complain(`${name}'s take didn't arrive: ${error.message}`, 'danger', { anchor: false });
			return answer("The studio couldn't open the recording");
		}
		const { start, trim, length } = placed;
		this.change(
			song => {
				let track = song.tracks.find(each => each.kind === 'audio' && each.name === name);
				if (!track || !fits(track, start, length)) {
					track = createTrack({
						kind: 'audio',
						name: track ? `${name} ${song.tracks.filter(each => each.name.startsWith(name)).length + 1}` : name,
					});
					song.tracks.push(track);
				}
				track.clips.push(createClip({ start, length, audio: { id, trim } }));
			},
			{ structure: true },
		);
		answer();
		new Notify({
			intent: 'success',
			content: `${name}'s take is in! Nudge it in its waveform if it's a little off.`,
			anchor: false,
		});
	},
};
