import { Notify } from '@vanilla-bean/components';
import { downloadAudio, generateKit, generateLoop, generateSound, getSounds } from '../api';
import { STEPS_PER_BAR } from '../engine/music';
import { createClip, createTrack, findTrack, fits } from '../engine/song';
import { recordingIds } from '../engine/songFile';

/** Recordings and library sounds, recorded or made with ElevenLabs: loading, making, dropping in, playing as instruments */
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

	/** Asks ElevenLabs through `ask`, `what` naming it while it's made; answers the result, or null after saying why */
	async generate(what, ask, body) {
		const asked = JSON.stringify([what, body]);
		const again = this.lastAsk === asked;
		const working = new Notify({ content: `Making ${what}...`, timeout: 0 });
		try {
			const result = await ask({ ...body, again });
			this.lastAsk = asked;
			await this.loadSounds();
			const made = result.sounds ?? [result.sound];
			const known = new Set(this.sounds.map(sound => sound.audioId));
			this.sounds.push(...made.filter(sound => !known.has(sound.audioId)));
			this.sounds.sort((a, b) => a.name.localeCompare(b.name));
			return result;
		} catch (error) {
			new Notify({
				intent: 'danger',
				content: `${what[0].toUpperCase()}${what.slice(1)} wasn't made: ${error.message}`,
			});
			return null;
		} finally {
			working.destroy();
		}
	},

	/** A sound made from words, into the library */
	async makeSound(description, seconds) {
		const made = await this.generate(`the sound "${description}"`, generateSound, { description, seconds });
		if (made) new Notify({ intent: 'success', content: `${made.sound.name} is in the sounds` });
		return made?.sound;
	},

	/** An instrument made from words: one held note, played up the scale on a track (the one given, or a new one) */
	async makeInstrument(description, track) {
		const made = await this.generate(`the instrument "${description}"`, generateSound, {
			description,
			seconds: 2,
			note: true,
		});
		if (!made) return false;
		if (track) await this.useSound(track, made.sound.audioId);
		else await this.soundInstrument(made.sound);
		return true;
	},

	/** A drum kit made from words, its eight hits on a drum track's pads (the one given, or a new one) as one change */
	async makeKit(description, track) {
		const made = await this.generate(`the "${description}" kit`, generateKit, { description });
		if (!made) return false;
		try {
			await Promise.all(
				made.sounds.map(async sound => this.engine.loadAudio(sound.audioId, await downloadAudio(sound.audioId))),
			);
		} catch (error) {
			new Notify({ intent: 'danger', content: `The kit didn't load: ${error.message}` });
			return false;
		}
		let trackId = track?.id;
		this.change(
			song => {
				let target = trackId && findTrack(song, trackId);
				if (!target) {
					target = createTrack({ kind: 'drums', name: `🥁 ${description}` });
					song.tracks.push(target);
					trackId = target.id;
				}
				target.pads = Object.fromEntries(
					made.sounds.map((sound, voice) => [voice, { audioId: sound.audioId, name: sound.name }]),
				);
			},
			{ structure: true },
		);
		this.select({ trackId });
		this.engine.preview(trackId, 0);
		new Notify({ intent: 'success', content: `The "${description}" kit is on the drums` });
		return true;
	},

	/** A loop made to the song's tempo and key, dropped in at the playhead as the bars it was made to fill */
	async makeLoop(description, bars) {
		const { bpm, key, scale } = this.song;
		const made = await this.generate(`the "${description}" loop`, generateLoop, {
			description,
			bars,
			bpm,
			key,
			scale: scale || 'major',
		});
		if (made) await this.addSound({ ...made.sound, duration: bars * this.barSeconds });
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
