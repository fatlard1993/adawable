import { describe, expect, test } from 'bun:test';

import { hostGuard, hostName } from './hosts';

const request = host => ({ headers: { get: name => (name === 'host' ? host : null) } });

describe('host guard', () => {
	test('reads the name a request was addressed to', () => {
		expect(hostName('Studio.local:8036')).toBe('studio.local');
		expect(hostName('[::1]:8037')).toBe('::1');
		expect(hostName('192.168.1.20')).toBe('192.168.1.20');
	});

	test("answers this machine's own names and addresses, and nothing else", () => {
		const allowed = hostGuard({ extra: ['studio.home'], interfaces: () => ['192.168.1.20'] });
		expect(allowed(request('localhost:8036'))).toBe(true);
		expect(allowed(request('192.168.1.20:8037'))).toBe(true);
		expect(allowed(request('studio.home:8036'))).toBe(true);
		expect(allowed(request('rebound.example:8036'))).toBe(false);
		expect(allowed(request(''))).toBe(false);
	});
});
