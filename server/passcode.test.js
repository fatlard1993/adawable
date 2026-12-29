import { mkdtempSync, readFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, test } from 'bun:test';

import { cookieFor, loadPasscode, passcodeGate } from './passcode';

describe('family passcode', () => {
	test('is made once and kept, unless one is asked for', () => {
		const folder = mkdtempSync(path.join(os.tmpdir(), 'adawable-passcode-'));
		const made = loadPasscode(folder);
		expect(made).toMatch(/^\d{6}$/);
		expect(loadPasscode(folder)).toBe(made);
		expect(readFileSync(path.join(folder, 'passcode'), 'utf8').trim()).toBe(made);
		expect(loadPasscode(folder, 'goat')).toBe('goat');
	});

	test('is shown to a device already let in, so it can be passed on', async () => {
		const gate = passcodeGate({ passcode: '424242', secret: 'test-secret' });
		const cookie = cookieFor('424242', 'test-secret');
		expect(cookie).toContain('HttpOnly');
		const request = {
			url: 'http://192.168.1.20:8036/api/passcode',
			method: 'GET',
			headers: { get: name => (name === 'cookie' ? cookie.split(';')[0] : null) },
		};
		const shown = await gate.route(request, { requestIP: () => ({ address: '192.168.1.50' }) });
		expect(await shown.json()).toEqual({ passcode: '424242' });
	});
});
