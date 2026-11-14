import { describe, expect, test } from 'bun:test';

import live, { lanAddresses } from './live';

describe('live screens', () => {
	test('lists only outside IPv4 addresses', () => {
		expect(
			lanAddresses({
				lo: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
				wifi: [
					{ family: 'IPv4', internal: false, address: '192.168.1.20' },
					{ family: 'IPv6', internal: false, address: 'fe80::1' },
				],
			}),
		).toEqual(['192.168.1.20']);
	});

	test("passes a screen's messages to the song's other screens only", () => {
		const screens = live({ port: 8036 });
		const socket = (song, inbox = []) => ({ data: { live: song }, inbox, send: message => inbox.push(message) });
		const desk = socket('a');
		const tv = socket('a');
		const elsewhere = socket('b');
		[desk, tv, elsewhere].forEach(each => screens.websocket.open(each));
		screens.websocket.message(desk, 'hi');
		expect(tv.inbox).toEqual(['hi']);
		expect(desk.inbox).toEqual([]);
		expect(elsewhere.inbox).toEqual([]);
		screens.websocket.close(tv);
		screens.websocket.message(desk, 'again');
		expect(tv.inbox).toEqual(['hi']);
	});

	test('says where to find this machine', async () => {
		const answer = await live({ port: 8036 }).route(new Request('http://localhost/api/address')).json();
		expect(answer.port).toBe(8036);
		expect(Array.isArray(answer.addresses)).toBe(true);
	});
});
