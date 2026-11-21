import { Notify } from '@vanilla-bean/components';
import {
	applyRolledSong,
	clearFades,
	crossfade,
	duplicateClip,
	findClip,
	findTrack,
	splitClip,
	uid,
} from '../engine/song';
import { isArcade } from '../arcadeMode';

/** Edits from menus and shortcuts: clips, fades, tracks, rolled songs */
export default {
	deleteSelected() {
		const { track, clip } = findClip(this.song, this.selection.clipId);
		if (!clip) return;
		this.change(() => track.clips.splice(track.clips.indexOf(clip), 1));
		this.select({ trackId: track.id });
		this.offerUndo('Deleted the clip');
	},

	offerUndo(content) {
		new Notify({
			intent: 'success',
			timeout: 8000,
			content,
			actions: [{ textContent: 'Undo', onPointerPress: () => this.undo() }],
		});
	},

	rollWholeSong() {
		this.engine.stop();
		this.change(song => applyRolledSong(song), { structure: true });
		this.select({ trackId: this.song.tracks[0]?.id });
		new Notify({
			intent: 'success',
			timeout: 10000,
			content: `Rolled a new song at ${this.song.bpm} bpm. Press play!`,
			actions: [{ textContent: 'Undo', onPointerPress: () => this.undo() }],
		});
	},

	/** Fades the selected clip in or out over a bar (a second press takes it off); null clears every fade */
	fadeSelected(which) {
		const { clip } = findClip(this.song, this.selection.clipId);
		if (!clip) return;
		this.change(() => {
			if (!which) return clearFades(clip);
			if (which === 'fadeOut' && clip.crossOut) {
				delete clip.crossOut;
				return;
			}
			clip[which] = clip[which] ? 0 : this.barSeconds;
		});
	},

	crossfadeSelected() {
		const { track, clip } = findClip(this.song, this.selection.clipId);
		if (!clip) return;
		let blended = false;
		this.change(() => (blended = crossfade(track, clip, this.barSeconds / 2)));
		if (!blended) {
			this.history.withdraw();
			this.transport.sync();
			new Notify({ intent: 'warning', content: 'Crossfades need a clip right after this one on the same track' });
		}
	},

	splitSelected(bar) {
		const { track, clip } = findClip(this.song, this.selection.clipId);
		if (!clip || bar <= clip.start || bar >= clip.start + clip.length) {
			new Notify({ intent: 'warning', content: 'Split inside a clip, between its bars' });
			return;
		}
		this.change(() => splitClip(track, clip, bar, this.barSeconds));
	},

	duplicateSelected() {
		const { track, clip } = findClip(this.song, this.selection.clipId);
		if (!clip) return;
		let copy;
		this.change(() => (copy = duplicateClip(track, clip)));
		this.select({ trackId: track.id, clipId: copy.id });
	},

	duplicateTrack(trackId) {
		const track = findTrack(this.song, trackId);
		if (!track) return;
		const copy = { ...structuredClone(track), id: uid(), name: `${track.name} copy` };
		copy.clips.forEach(clip => (clip.id = uid()));
		this.change(song => song.tracks.splice(song.tracks.indexOf(track) + 1, 0, copy), { structure: true });
	},

	deleteTrack(trackId) {
		const track = findTrack(this.song, trackId);
		if (!track || isArcade()) return;
		this.change(song => song.tracks.splice(song.tracks.indexOf(track), 1), { structure: true });
		if (this.selection.trackId === trackId) this.select({ trackId: this.song.tracks[0]?.id });
		this.offerUndo(`Deleted ${track.name}`);
	},
};
