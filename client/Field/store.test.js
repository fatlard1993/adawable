import { describe, expect, test } from 'bun:test';

import { MemoryStore, sendWaiting } from './store';

const take = (id, recordedAt, extra = {}) => ({
	id,
	name: id,
	blob: new Blob(['x']),
	duration: 1,
	by: 'Emma',
	recordedAt,
	status: 'waiting',
	...extra,
});

describe('field recordings', () => {
	test('send each waiting one, file then library entry, and mark them sent', async () => {
		const store = new MemoryStore();
		await store.put(take('bark', 2));
		await store.put(take('bleat', 1));
		await store.put(take('old', 0, { status: 'sent' }));
		const registered = [];
		const sent = await sendWaiting(store, {
			upload: async () => `file${registered.length}`,
			register: async entry => (registered.push(entry), { ok: true }),
		});
		expect(sent).toBe(2);
		expect(registered.map(({ name, key }) => [name, key])).toEqual([
			['bark', 'bark'],
			['bleat', 'bleat'],
		]);
		expect((await store.list()).every(({ status }) => status === 'sent')).toBe(true);
	});

	test('stop at the first dropout, keeping the uploaded file for next time', async () => {
		const store = new MemoryStore();
		await store.put(take('bark', 2));
		await store.put(take('bleat', 1));
		let uploads = 0;
		const sent = await sendWaiting(store, {
			upload: async () => `file${++uploads}`,
			register: async () => {
				throw new Error('offline');
			},
		});
		expect(sent).toBe(0);
		expect(uploads).toBe(1);
		const [bark, bleat] = await store.list();
		expect(bark).toMatchObject({ status: 'waiting', audioId: 'file1' });
		expect(bleat.audioId).toBeUndefined();

		const again = await sendWaiting(store, { upload: async () => 'file9', register: async () => ({ ok: true }) });
		expect(again).toBe(2);
		expect((await store.list())[0].audioId).toBe('file1');
	});

	test('one the studio already has counts as sent', async () => {
		const store = new MemoryStore();
		await store.put(take('bark', 1, { audioId: 'file1' }));
		expect(
			await sendWaiting(store, { upload: async () => 'x', register: async () => ({ ok: false, status: 409 }) }),
		).toBe(1);
	});
});
