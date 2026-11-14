import os from 'os';

import { lanAddresses } from './live';

const REFRESH_MS = 10000;

/** The name a request was addressed to, without its port: `[::1]:8036` and `studio:8036` alike */
export const hostName = header => {
	if (!header) return '';
	const bracketed = header.match(/^\[([^\]]+)\]/);
	return (bracketed ? bracketed[1] : header.replace(/:\d+$/, '')).toLowerCase();
};

/**
 * Answers only requests addressed to this machine by a name it actually has. A page that points a name of its own
 * at this machine (DNS rebinding) gets nowhere, even though its requests look same-origin to the browser.
 */
export const hostGuard = ({ extra = [], interfaces = lanAddresses } = {}) => {
	let names = null;
	let checked = 0;
	const known = () => {
		if (!names || Date.now() - checked > REFRESH_MS) {
			const machine = os.hostname().toLowerCase();
			names = new Set([
				'localhost',
				'127.0.0.1',
				'::1',
				machine,
				`${machine}.local`,
				...interfaces(),
				...extra.map(name => name.toLowerCase()),
			]);
			checked = Date.now();
		}
		return names;
	};
	return request => known().has(hostName(request.headers.get('host')));
};
