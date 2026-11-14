import { Notify } from '@vanilla-bean/components';
import { downloadAudio, getSounds } from '../api';
import { STEPS_PER_BAR } from '../engine/music';
import { createClip, createTrack, findTrack, fits } from '../engine/song';
import { recordingIds } from '../engine/songFile';

/** Recordings and the field recorder's sounds: loading them, dropping them in, playing them as instruments */
export default {
	async loadRecordings() {
		const ids = recordingIds(this.song);
		await Promise.all(
			[...new Set(ids)].map(async id => {
				try {
					await this.engine.loadAudio(id, await downloadAudio(id));
				} catch (error) {
					new Notify({ intent: 'warning', content: `A recording didn't load: ${error.message}` });
				}
			}),
		);
		this.arrangement?.draw();
		this.refreshEditor();
	},

	/** The field recorder's sounds, for instruments and pads to play */
	async loadSounds() {
		const result = await getSounds();
		this.sounds =
			result.status === 'success' && Array.isArray(result.body)
				? result.body.sort((a, b) => a.name.localeCompare(b.name))
				: [];
		this.arrangement?.renderHeaders();
	},

	/** Sets a track to play a sound: as its instrument, or on one of its drum pads (null puts the built-in drum back) */
	async useSound(track, audioId, voice) {
		const sound = this.sounds?.find(each => each.audioId === audioId);
		if (audioId) {
			try {
				await this.engine.loadAudio(audioId, await downloadAudio(audioId));
			} catch (error) {
				new Notify({ intent: 'danger', content: `That sound didn't load: ${error.message}` });
				return;
			}
		}
		this.change(
			song => {
				const target = findTrack(song, track.id);
				if (!target) return;
				const pick = audioId ? { audioId, name: sound?.name || 'Sound' } : null;
				if (voice === undefined) {
					target.instrument = 'sound';
					target.sample = pick;
				} else {
					target.pads = { ...target.pads, [voice]: pick };
					if (!pick) delete target.pads[voice];
				}
			},
			{ structure: true },
		);
		if (audioId) this.engine.preview(track.id, voice ?? 60);
	},

	/** A new track that plays a sound on the keys */
	async soundInstrument(sound) {
		const track = createTrack({ kind: 'synth', name: `🐾 ${sound.name}`, instrument: 'sound' });
		this.change(song => song.tracks.push(track), { structure: true });
		await this.useSound(track, sound.audioId);
		this.select({ trackId: track.id });
		new Notify({ intent: 'success', content: `${sound.name} is an instrument! Play it with A S D F G H J K.` });
	},

	/** A sound from the library, dropped in at the playhead: on the selected microphone track if it fits, else its own */
	async addSound(sound) {
		try {
			await this.engine.loadAudio(sound.audioId, await downloadAudio(sound.audioId));
		} catch (error) {
			new Notify({ intent: 'danger', content: `${sound.name} didn't load: ${error.message}` });
			return;
		}
		const start = Math.floor(this.engine.currentStep() / STEPS_PER_BAR);
		const length = Math.max(1, Math.ceil((sound.duration || this.barSeconds) / this.barSeconds));
		let clipId;
		let trackId;
		this.change(
			song => {
				const selected = findTrack(song, this.selection.trackId);
				let track = selected?.kind === 'audio' && fits(selected, start, length) ? selected : null;
				if (!track) {
					track = createTrack({ kind: 'audio', name: `🐾 ${sound.name}` });
					song.tracks.push(track);
				}
				const clip = createClip({ start, length, audio: { id: sound.audioId, trim: 0 } });
				track.clips.push(clip);
				clipId = clip.id;
				trackId = track.id;
			},
			{ structure: true },
		);
		this.select({ trackId, clipId });
		new Notify({ intent: 'success', content: `${sound.name} is in at bar ${start + 1}` });
	},
};
