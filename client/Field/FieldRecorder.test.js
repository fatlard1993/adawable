import { afterEach, describe, expect, test } from 'bun:test';

import FieldRecorder from './FieldRecorder';
import { MemoryStore } from './store';

afterEach(() => {
	document.body.innerHTML = '';
});

describe('field recorder page', () => {
	test("shows what's waiting on the phone, and what's in the studio", async () => {
		global.fetch = async () => {
			throw new Error('offline');
		};
		const page = new FieldRecorder({ appendTo: document.body });
		await new Promise(resolve => setTimeout(resolve, 30));
		page.store = new MemoryStore();
		await page.store.put({
			id: 'a',
			name: 'Goat bleat',
			by: 'Emma',
			blob: new Blob(['x']),
			duration: 2.4,
			recordedAt: 2,
			status: 'waiting',
		});
		await page.store.put({
			id: 'b',
			name: 'Bucket drum',
			by: 'Emma',
			blob: new Blob(['x']),
			duration: 1,
			recordedAt: 1,
			status: 'sent',
		});
		URL.createObjectURL ??= () => 'blob:x';
		await page.send();
		const text = document.body.textContent;
		expect(text).toContain('1 saved on this phone, waiting for Wi-Fi');
		expect(text).toContain('Goat bleat');
		expect(text).toContain('2.4s · Saved on this phone');
		expect(text).toContain('In the studio ✓');
		page.destroy();
	});
});
