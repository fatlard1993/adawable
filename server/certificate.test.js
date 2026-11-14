import { mkdtempSync, readFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, test } from 'bun:test';

import { ensureCertificate, subjectNames } from './certificate';

describe('certificate', () => {
	test('vouches for localhost and every home-network address', () => {
		expect(subjectNames(['192.168.1.20'])).toBe('DNS:localhost,IP:127.0.0.1,IP:192.168.1.20');
	});

	test.if(Boolean(Bun.which('openssl')))('is made once, and again only for an address it does not cover', () => {
		const folder = mkdtempSync(path.join(os.tmpdir(), 'adawable-cert-'));
		const first = ensureCertificate(folder, ['10.0.0.2']);
		expect(first.cert).toContain('BEGIN CERTIFICATE');
		expect(first.key).toContain('PRIVATE KEY');
		expect(ensureCertificate(folder, ['10.0.0.2']).cert).toBe(first.cert);
		const second = ensureCertificate(folder, ['10.0.0.3']);
		expect(second.cert).not.toBe(first.cert);
		expect(readFileSync(path.join(folder, 'names.txt'), 'utf8')).toContain('IP:10.0.0.2');
		expect(ensureCertificate(folder, ['10.0.0.2']).cert).toBe(second.cert);
	});
});
