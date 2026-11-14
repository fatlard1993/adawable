const DATABASE = 'adawable-field';
const TAKES = 'takes';

const request = operation =>
	new Promise((resolve, reject) => {
		operation.onsuccess = () => resolve(operation.result);
		operation.onerror = () => reject(operation.error);
	});

/** Recordings kept on this phone until the studio has them, surviving closed pages and dropped Wi-Fi */
export class PhoneStore {
	open() {
		if (!this.ready) {
			const opening = indexedDB.open(DATABASE, 1);
			opening.onupgradeneeded = () => opening.result.createObjectStore(TAKES, { keyPath: 'id' });
			this.ready = request(opening);
		}
		return this.ready;
	}

	async run(mode, use) {
		const db = await this.open();
		return request(use(db.transaction(TAKES, mode).objectStore(TAKES)));
	}

	async list() {
		return (await this.run('readonly', store => store.getAll())).sort((a, b) => b.recordedAt - a.recordedAt);
	}

	put(take) {
		return this.run('readwrite', store => store.put(take));
	}

	remove(id) {
		return this.run('readwrite', store => store.delete(id));
	}
}

/** The same shelf in memory, for tests and for browsers that won't keep anything */
export class MemoryStore {
	takes = new Map();

	async list() {
		return [...this.takes.values()].sort((a, b) => b.recordedAt - a.recordedAt);
	}

	async put(take) {
		this.takes.set(take.id, { ...take });
	}

	async remove(id) {
		this.takes.delete(id);
	}
}

/**
 * Sends every recording still waiting: the sound file first, then its entry in the studio's library. A recording
 * the studio already has (the answer was lost on the way back) counts as sent. Stops at the first failure, since
 * that usually means the Wi-Fi is gone, and the rest wait for the next try.
 */
export const sendWaiting = async (store, { upload, register }) => {
	let sent = 0;
	for (const take of await store.list()) {
		if (take.status === 'sent') continue;
		try {
			const audioId = take.audioId || (await upload(take.blob));
			if (!take.audioId) await store.put({ ...take, audioId });
			const result = await register({
				name: take.name,
				audioId,
				duration: take.duration,
				by: take.by,
				recordedAt: take.recordedAt,
				key: take.id,
			});
			if (!result.ok && result.status !== 409) throw new Error(`The studio said ${result.status}`);
			await store.put({ ...take, audioId, status: 'sent' });
			sent++;
		} catch {
			break;
		}
	}
	return sent;
};
