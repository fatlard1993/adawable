import { Notify, failureReason } from '@vanilla-bean/components';
import { updateSong } from '../api';
import { createSong } from '../engine/song';

const SAVE_DELAY = 800;
const SAVE_RETRY = 5000;
const KEEPALIVE_LIMIT = 60000; // bytes, inside the 64KB browsers allow

const unsavedKey = id => `adawable.unsaved.${id}`;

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
		this.sending = body.updated;
		const { kept } = this;
		const result = await updateSong(this.record.id, { body, onConflict: () => undefined });
		if (result.conflict) return this.showConflict(result.conflict.current);
		this.failing = result.status === 'error';
		if (this.failing) {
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
		if (kept && kept === this.kept) this.dropKept();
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
		this.dropKept();
		this.checkpoint();
		this.record = { ...this.record, ...record };
		this.restore({ ...createSong(), tracks: [], ...record.song });
	},

	/** Leaves the song in this browser for the next time it's opened here; `sending` is the save still unanswered */
	keep(save) {
		try {
			localStorage.setItem(
				unsavedKey(this.record.id),
				JSON.stringify({ ...save, sending: this.saving ? this.sending : null }),
			);
			this.kept = save.updated;
		} catch {
			// Storage is full or turned off: there is nowhere left to put it
		}
	},

	dropKept() {
		this.kept = null;
		localStorage.removeItem(unsavedKey(this.record.id));
	},

	/** Takes up what an earlier page couldn't save before it closed, asking first if the song has changed since */
	pickUpKept() {
		const stored = localStorage.getItem(unsavedKey(this.record.id));
		if (!stored) return;
		const { song, updated, _v, sending } = JSON.parse(stored);
		this.kept = updated;
		const current = this.record;
		const unchanged = current._v === _v || (sending && current.updated === sending);
		if (!unchanged) {
			this.record = { ...current, _v };
			this.showConflict(current);
		}
		this.checkpoint();
		this.restore({ ...createSong(), tracks: [], ...song });
		this.save();
	},

	/**
	 * Saves when the page is hidden, and once more as it closes. A closing page can't hear an answer, so when that
	 * last save might not land (another is on its way, the server is failing, a question is open, or the song is too
	 * long for a request that outlives the page) the song is kept in this browser instead.
	 */
	wireSaving() {
		const leaving = () => {
			if (!this.saveTimer && !this.saving && !this.conflict) return;
			clearTimeout(this.saveTimer);
			this.saveTimer = null;
			const save = { song: this.song, updated: Date.now(), _v: this.record._v };
			const body = JSON.stringify(save);
			const tooLong = new TextEncoder().encode(body).length > KEEPALIVE_LIMIT;
			if (this.saving || this.failing || this.conflict || tooLong) return this.keep(save);
			// eslint-disable-next-line vbc/overlay.request-result -- sent as the page closes; nothing is left to show a failure on
			fetch(`/api/songs/${this.record.id}`, {
				method: 'PATCH',
				keepalive: true,
				headers: { 'content-type': 'application/json' },
				body,
			}).catch(() => {});
		};
		const hidden = () => document.visibilityState === 'hidden' && this.saveTimer && this.flush();
		const back = () => this.kept && this.save();
		window.addEventListener('pagehide', leaving);
		window.addEventListener('pageshow', back);
		document.addEventListener('visibilitychange', hidden);
		this.addCleanup('saving', () => {
			window.removeEventListener('pagehide', leaving);
			window.removeEventListener('pageshow', back);
			document.removeEventListener('visibilitychange', hidden);
		});
	},
};
