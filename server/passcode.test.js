import { mkdtempSync, readFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, test } from 'bun:test';

import { cookieFor, loadPasscode, loadSecret, oneAddress, passcodeGate } from './passcode';

const secret = 'test-secret';

const from = address => ({ requestIP: () => ({ address }) });

/** A request as Bun hands one to the server; the test setup's browser Request would drop the cookie header */
const ask = (url, { method = 'GET', cookie, body, secure = false, length } = {}) => {
	const headers = new Map(
		Object.entries({ ...(cookie && { cookie }), ...(length && { 'content-length': String(length) }) }),
	);
	return {
		url: `${secure ? 'https' : 'http'}://192.168.1.20:${secure ? 8037 : 8036}${url}`,
		method,
		headers: { get: name => headers.get(name.toLowerCase()) ?? null },
		json: async () => body,
	};
};

describe('family passcode', () => {
	test('is made once and kept, unless one is asked for', () => {
		const folder = mkdtempSync(path.join(os.tmpdir(), 'adawable-passcode-'));
		const made = loadPasscode(folder);
		expect(made).toMatch(/^\d{6}$/);
		expect(loadPasscode(folder)).toBe(made);
		expect(readFileSync(path.join(folder, 'passcode'), 'utf8').trim()).toBe(made);
		expect(loadPasscode(folder, 'goat')).toBe('goat');
	});

	test('keeps the API from other devices until they give it, then remembers them', async () => {
		const gate = passcodeGate({ passcode: '424242', secret, ownAddresses: () => ['192.168.1.20'] });
		const phone = from('192.168.1.50');
		expect((await gate.route(ask('/api/songs'), phone)).status).toBe(401);
		expect((await gate.route(ask('/api/live/s1'), phone)).status).toBe(401);
		expect(await gate.route(ask('/'), phone)).toBeUndefined();
		expect(await (await gate.route(ask('/api/unlock'), phone)).json()).toEqual({ locked: true });

		const wrong = await gate.route(ask('/api/unlock', { method: 'POST', body: { passcode: '111111' } }), phone);
		expect(wrong.status).toBe(403);
		const right = await gate.route(ask('/api/unlock', { method: 'POST', body: { passcode: '424242' } }), phone);
		expect(right.status).toBe(200);
		const cookie = cookieFor('424242', secret).split(';')[0];
		expect(cookieFor('424242', secret)).toContain('HttpOnly');
		expect(cookie).not.toContain('424242');
		expect((await gate.route(ask('/api/songs', { cookie: cookieFor('999999', secret) }), phone)).status).toBe(401);
		expect(await gate.route(ask('/api/songs', { cookie }), phone)).toBeUndefined();
		expect(await (await gate.route(ask('/api/passcode', { cookie }), phone)).json()).toEqual({ passcode: '424242' });
	});

	test('always lets this computer in, and never hands the passcode to a stranger', async () => {
		const gate = passcodeGate({ passcode: '424242', secret, ownAddresses: () => ['192.168.1.20'] });
		expect(await gate.route(ask('/api/songs'), from('127.0.0.1'))).toBeUndefined();
		expect(await gate.route(ask('/api/songs'), from('::ffff:192.168.1.20'))).toBeUndefined();
		expect((await gate.route(ask('/api/passcode'), from('192.168.1.50'))).status).toBe(401);
	});

	test('slows guessing down', async () => {
		const gate = passcodeGate({ passcode: '424242', secret, now: () => 1000 });
		const guess = () =>
			gate.route(ask('/api/unlock', { method: 'POST', body: { passcode: '000000' } }), from('10.0.0.9'));
		for (let tries = 0; tries < 8; tries++) expect((await guess()).status).toBe(403);
		expect((await guess()).status).toBe(429);
		const right = await gate.route(
			ask('/api/unlock', { method: 'POST', body: { passcode: '424242' } }),
			from('10.0.0.9'),
		);
		expect(right.status).toBe(429);
	});
});

describe('device cookies', () => {
	test("are signed with the studio's own secret, so a cookie can't be walked back to the passcode", () => {
		const folder = mkdtempSync(path.join(os.tmpdir(), 'adawable-secret-'));
		const made = loadSecret(folder);
		expect(made).toMatch(/^[0-9a-f]{64}$/);
		expect(loadSecret(folder)).toBe(made);
		expect(cookieFor('424242', made)).not.toBe(
			cookieFor('424242', loadSecret(mkdtempSync(path.join(os.tmpdir(), 'x-')))),
		);
	});

	test('a wrong cookie is a guess: counted toward the limit, and dropped so the device asks again', async () => {
		const gate = passcodeGate({ passcode: '424242', secret, now: () => 1000 });
		const guess = (code, url = '/api/songs') =>
			gate.route(ask(url, { cookie: cookieFor(code, secret).split(';')[0] }), from('10.0.0.9'));
		const first = await guess('000001');
		expect(first.status).toBe(401);
		expect(await (await guess('000002', '/api/unlock')).json()).toEqual({ locked: true });
		for (let tries = 2; tries < 8; tries++) expect((await guess(`00000${tries}`)).status).toBe(401);
		expect((await guess('000009')).status).toBe(429);
		expect(await guess('424242')).toBeUndefined();
		const right = await gate.route(
			ask('/api/unlock', { method: 'POST', body: { passcode: '424242' } }),
			from('10.0.0.9'),
		);
		expect(right.status).toBe(429);
	});

	test('are Secure when given over TLS, and a passcode sent as a flood is turned away unread', async () => {
		expect(cookieFor('424242', secret, { secure: true })).toContain('; Secure');
		expect(cookieFor('424242', secret)).not.toContain('Secure');
		const gate = passcodeGate({ passcode: '424242', secret });
		let read = false;
		const flood = {
			...ask('/api/unlock', { method: 'POST', length: 5_000_000 }),
			json: async () => ((read = true), {}),
		};
		expect((await gate.route(flood, from('10.0.0.7'))).status).toBe(413);
		expect(read).toBe(false);
	});
});

describe('one address', () => {
	const canonical = oneAddress({ port: 8036, securePort: 8037, ownAddresses: () => ['172.17.0.1', '192.168.1.20'] });

	test("sends a device's page to the secure address on its own network, keeping the path", () => {
		const moved = canonical(new Request('http://studio.local:8036/?x=1'), from('192.168.1.50'));
		expect(moved.status).toBe(302);
		expect(moved.headers.get('location')).toBe('https://192.168.1.20:8037/?x=1');
	});

	test('leaves the right address, the API, and this computer alone', () => {
		expect(canonical(new Request('https://192.168.1.20:8037/'), from('192.168.1.50'))).toBeUndefined();
		expect(canonical(new Request('http://studio.local:8036/api/songs'), from('192.168.1.50'))).toBeUndefined();
		expect(canonical(new Request('http://localhost:8036/'), from('127.0.0.1'))).toBeUndefined();
		expect(canonical(new Request('http://studio.local:8036/'), from('10.9.9.9'))).toBeUndefined();
	});
});
