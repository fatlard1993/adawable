import { keyToPitch } from '../engine/keyboard';
import { findTrack } from '../engine/song';

/** Typing, or in a dialog with keys of its own: the karaoke stage is a dialog too, but its keys are the studio's */
const typing = event =>
	event.target.closest?.('input, select, textarea, [contenteditable], dialog:not(.karaoke-stage)');
/** Keys a focused button or open menu answers itself: pressing, choosing, closing, moving between items */
const NAVIGATION_KEYS = new Set([
	' ',
	'enter',
	'escape',
	'arrowup',
	'arrowdown',
	'arrowleft',
	'arrowright',
	'tab',
	'home',
	'end',
]);
const pressable = event =>
	event.target.closest?.('button, a[href], [role="button"], [role="menu"], [role="menuitem"], [popover]');

/** The computer keyboard: shortcuts, and the keys that play the selected track */
export default {
	wireKeyboard() {
		const down = event => {
			if (typing(event)) return;
			const key = event.key.toLowerCase();
			const command = event.ctrlKey || event.metaKey;
			if (!command && NAVIGATION_KEYS.has(key) && pressable(event)) return;

			if (command && key === 'z') return (event.preventDefault(), event.shiftKey ? this.redo() : this.undo());
			if (command && key === 'y') return (event.preventDefault(), this.redo());
			if (command && key === 'd') return (event.preventDefault(), this.duplicateSelected());
			if (command && key === 'r') return (event.preventDefault(), this.toggleRecord());
			if (command || event.altKey) return;

			if (this.karaoke) {
				if (key === 'escape') return this.closeKaraoke();
				if (key === 'enter') return (event.preventDefault(), this.karaoke.tap());
				if (key === ' ') return (event.preventDefault(), this.karaoke.togglePlay());
			}
			if (key === ' ') return (event.preventDefault(), this.togglePlay());
			if (key === 'enter' || key === 'home') return (event.preventDefault(), this.engine.seek(0));
			if (key === 'delete' || key === 'backspace') return (event.preventDefault(), this.deleteSelected());
			if (key === 'escape') return this.select({ trackId: this.selection.trackId });
			if (key === 'arrowup' || key === 'arrowdown')
				return (event.preventDefault(), this.moveSelection(key === 'arrowup' ? -1 : 1));

			const track = findTrack(this.song, this.selection.trackId);
			if (!track) return;

			if (track.kind === 'audio') {
				if (key === 'r' && !event.repeat) this.toggleRecord();
				return;
			}

			if (key === 'z' || key === 'x') {
				this.octave = Math.max(1, Math.min(7, this.octave + (key === 'z' ? -1 : 1)));
				this.showHint();
				return;
			}

			const pitch = keyToPitch(key, {
				kind: track.kind,
				scale: this.song.scale,
				root: this.song.key,
				octave: this.octave,
			});
			if (pitch === null) return;
			event.preventDefault();
			if (event.repeat || this.heldNotes.has(key)) return;
			this.engine.resume();
			this.startNote(key, track, pitch);
		};

		const up = event => {
			const key = event.key.toLowerCase();
			if (this.heldNotes.has(key)) this.endNote(key);
		};

		window.addEventListener('keydown', down);
		window.addEventListener('keyup', up);
		this.addCleanup('keyboard', () => {
			window.removeEventListener('keydown', down);
			window.removeEventListener('keyup', up);
		});
	},

	moveSelection(direction) {
		const index = this.song.tracks.findIndex(({ id }) => id === this.selection.trackId);
		const next = this.song.tracks[Math.max(0, Math.min(this.song.tracks.length - 1, index + direction))];
		if (next) this.select({ trackId: next.id });
	},
};
