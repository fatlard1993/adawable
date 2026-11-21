import { createHash, randomInt, timingSafeEqual } from 'crypto';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';

import { requestMatch } from '@vanilla-bean/components/app';

const COOKIE = 'adawable_key';
const YEAR = 365 * 24 * 60 * 60;
const TRIES = 8;
const TRIES_WINDOW_MS = 60000;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/** The family passcode: the one asked for, else the one made on the first run, kept beside the songs */
export const loadPasscode = (folder, asked) => {
	if (asked) return String(asked);
	const file = path.join(folder, 'passcode');
	if (existsSync(file)) return readFileSync(file, 'utf8').trim();
	const made = String(randomInt(0, 1000000)).padStart(6, '0');
	writeFileSync(file, `${made}\n`, { mode: 0o600 });
	return made;
};

const token = passcode => createHash('sha256').update(`adawable:${passcode}`).digest('hex');

/** The cookie a device keeps once it gave the passcode: a fingerprint of it, never the passcode itself */
export const cookieFor = passcode =>
	`${COOKIE}=${token(passcode)}; Path=/; Max-Age=${10 * YEAR}; HttpOnly; SameSite=Lax`;

const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

const cookieOf = request =>
	(request.headers.get('cookie') || '')
		.split(';')
		.map(part => part.trim().split('='))
		.find(([name]) => name === COOKIE)?.[1] || '';

/** Whether a request came from this computer itself, by its loopback or one of its own addresses */
export const fromHere = (request, server, ownAddresses = () => []) => {
	const address = server?.requestIP?.(request)?.address;
	return Boolean(address) && (LOOPBACK.has(address) || ownAddresses().includes(address.replace(/^::ffff:/, '')));
};

/**
 * Keeps the songs to the family: the API answers a device once it has given the passcode (remembered in a cookie),
 * and always answers this computer itself. The page loads for anyone, so it can ask.
 */
export const passcodeGate = ({ passcode, ownAddresses = () => [], now = Date.now }) => {
	const key = token(passcode);
	const tries = new Map();

	const allowed = (request, server) => fromHere(request, server, ownAddresses) || same(cookieOf(request), key);

	const tooMany = address => {
		const seen = tries.get(address);
		if (!seen || now() - seen.since > TRIES_WINDOW_MS) {
			tries.set(address, { count: 1, since: now() });
			return false;
		}
		seen.count++;
		return seen.count > TRIES;
	};

	return {
		allowed,

		/** The passcode's own routes, then a 401 for any other API request from a device that hasn't given it */
		async route(request, server) {
			if (requestMatch('GET', '/api/unlock', request)) return Response.json({ locked: !allowed(request, server) });
			if (requestMatch('POST', '/api/unlock', request)) {
				const address = server?.requestIP?.(request)?.address || 'unknown';
				if (tooMany(address))
					return Response.json({ error: 'Too many tries. Wait a minute and try again.' }, { status: 429 });
				const { passcode: given } = await request.json().catch(() => ({}));
				if (!same(token(String(given ?? '').trim()), key))
					return Response.json({ error: "That isn't the passcode" }, { status: 403 });
				tries.delete(address);
				return Response.json({ locked: false }, { headers: { 'set-cookie': cookieFor(passcode) } });
			}
			const url = new URL(request.url);
			if (!url.pathname.startsWith('/api/') || allowed(request, server)) {
				if (requestMatch('GET', '/api/passcode', request)) return Response.json({ passcode });
				return undefined;
			}
			return Response.json({ error: 'This studio needs its passcode' }, { status: 401 });
		},
	};
};

const subnet = address => address.split('.').slice(0, 3).join('.');

/**
 * Every device opens the studio at one address: the secure one, on this machine's address in the device's own
 * network. So what a browser keeps for a site (arcade mode, the field recorder's waiting sounds) is the same whichever
 * link or name it came by. This computer itself is left where it is.
 */
export const oneAddress = ({ port, securePort, ownAddresses = () => [] }) => {
	return (request, server) => {
		if (request.method !== 'GET' || fromHere(request, server, ownAddresses)) return undefined;
		const url = new URL(request.url);
		if (url.pathname.startsWith('/api/')) return undefined;
		const device = (server?.requestIP?.(request)?.address || '').replace(/^::ffff:/, '');
		const address = ownAddresses().find(own => subnet(own) === subnet(device));
		if (!address) return undefined;
		const wanted = securePort ? `https://${address}:${securePort}` : `http://${address}:${port}`;
		if (url.origin === wanted) return undefined;
		return Response.redirect(`${wanted}${url.pathname}${url.search}`, 302);
	};
};
