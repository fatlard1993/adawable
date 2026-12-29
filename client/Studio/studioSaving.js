import { Notify, failureReason } from '@vanilla-bean/components';
import { updateSong } from '../api';
import { createSong } from '../engine/song';

const SAVE_DELAY = 800;
const SAVE_RETRY = 5000;
const KEEPALIVE_LIMIT = 60000;

/** Saving: as you go, on leaving, and when another screen changed the song too */
export default {
	save() {
		clearTimeout(this.saveTimer);
		this.saveTimer = setTimeout(() => this.flush(), SAVE_DELAY);
	},

	/**
	 * Saves the song over the version this screen last saw. When another screen saved in between, nothing is
	 * overwritten until someone picks which to keep; a save that fails for any other reason tries again shortly.
	 * One save goes at a time: changes made while one is on its way go in the next, over the version it brings back.
	 */
	async flush({ force = false } = {}) {
		clearTimeout(this.saveTimer);
		this.saveTimer = null;
		if (this.conflict && !force) return;
		if (this.saving) {
			this.saveAgain = true;
			return;
		}
		this.saving = true;
		try {
			await this.sendSave(force);
		} finally {
			this.saving = false;
			if (this.saveAgain) {
				this.saveAgain = false;
				this.flush();
			}
		}
	},

	async sendSave(force) {
		const body = { song: this.song, updated: Date.now(), ...(!force && { _v: this.record._v }) };
		const result = await updateSong(this.record.id, { body, onConflict: () => undefined });
		if (result.conflict) return this.showConflict(result.conflict.current);
		if (result.status === 'error') {
			if (!this.saveFailed)
				this.saveFailed = new Notify({
					intent: 'danger',
					content: `Couldn't save, trying again: ${failureReason(result)}`,
					anchor: false,
					onClose: () => (this.saveFailed = null),
				});
			this.saveTimer = setTimeout(() => this.flush(), SAVE_RETRY);
			return;
		}
		this.record._v = result.body?._v ?? this.record._v;
		this.saveFailed?.close();
	},

	showConflict(current) {
		if (this.conflict) return;
		this.conflict = current;
		new Notify({
			intent: 'warning',
			content: 'This song was changed on another screen too. Which one should stay?',
			anchor: false,
			onClose: () => {
				if (this.conflict === current) this.conflict = null;
			},
			actions: [
				{
					textContent: 'Keep mine',
					onPointerPress: () => {
						this.conflict = null;
						this.flush({ force: true });
					},
				},
				{ textContent: 'Use the other one', onPointerPress: () => this.adopt(current) },
			],
		});
	},

	/** Takes the other screen's version of the song; undo still brings this screen's back */
	adopt(record) {
		this.conflict = null;
		this.checkpoint();
		this.record = { ...this.record, ...record };
		this.restore({ ...createSong(), tracks: [], ...record.song });
	},

	/** Saves when the page is hidden, and tries once more as it closes, so the last edits aren't lost */
	wireSaving() {
		const leaving = () => {
			if ((!this.saveTimer && !this.saving) || this.conflict) return;
			clearTimeout(this.saveTimer);
			this.saveTimer = null;
			const body = JSON.stringify({ song: this.song, updated: Date.now(), _v: this.record._v });
			if (body.length > KEEPALIVE_LIMIT) return;
			// eslint-disable-next-line vbc/overlay.request-result -- sent as the page closes; nothing is left to show a failure on
			fetch(`/api/songs/${this.record.id}`, {
				method: 'PATCH',
				keepalive: true,
				headers: { 'content-type': 'application/json' },
				body,
			}).catch(() => {});
		};
		const hidden = () => document.visibilityState === 'hidden' && this.saveTimer && this.flush();
		window.addEventListener('pagehide', leaving);
		document.addEventListener('visibilitychange', hidden);
		this.addCleanup('saving', () => {
			window.removeEventListener('pagehide', leaving);
			document.removeEventListener('visibilitychange', hidden);
		});
	},
};
