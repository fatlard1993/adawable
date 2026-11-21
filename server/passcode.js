import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';

import { requestMatch } from '@vanilla-bean/components/app';

const COOKIE = 'adawable_key';
const YEAR = 365 * 24 * 60 * 60;
const TRIES = 8;
const TRIES_WINDOW_MS = 60000;
const UNLOCK_BODY_BYTES = 1024;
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

/** The secret device cookies are signed with, made on the first run and kept beside the passcode */
export const loadSecret = folder => {
	const file = path.join(folder, 'cookie-secret');
	if (existsSync(file)) return readFileSync(file, 'utf8').trim();
	const made = randomBytes(32).toString('hex');
	writeFileSync(file, `${made}\n`, { mode: 0o600 });
	return made;
};

// Signed with the secret, so a cookie that leaks can't be walked back to six digits by trying them all
const token = (passcode, secret) => createHmac('sha256', secret).update(`adawable:${passcode}`).digest('hex');

/** The cookie a device keeps once it gave the passcode, Secure when it was given over TLS */
export const cookieFor = (passcode, secret, { secure = false } = {}) =>
	`${COOKIE}=${token(passcode, secret)}; Path=/; Max-Age=${10 * YEAR}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;

const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

const cookieOf = request =>
	(request.headers.get('cookie') || '')
		.split(';')
		.map(part => part.trim().split('='))
		.find(([name]) => name === COOKIE)?.[1] || '';

/** A request's body as text, or null once it runs past what a passcode could need, without reading the rest */
const smallBody = async request => {
	if (Number(request.headers.get('content-length')) > UNLOCK_BODY_BYTES) return null;
	if (!request.body) return typeof request.text === 'function' ? request.text() : JSON.stringify(await request.json());
	const reader = request.body.getReader();
	const chunks = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.length;
		if (size > UNLOCK_BODY_BYTES) {
			reader.cancel().catch(() => {});
			return null;
		}
		chunks.push(value);
	}
	return Buffer.concat(chunks).toString('utf8');
};

const parsed = text => {
	try {
		return JSON.parse(text) ?? {};
	} catch {
		return {};
	}
};

/** Whether a request came from this computer itself, by its loopback or one of its own addresses */
export const fromHere = (request, server, ownAddresses = () => []) => {
	const address = server?.requestIP?.(request)?.address;
	return Boolean(address) && (LOOPBACK.has(address) || ownAddresses().includes(address.replace(/^::ffff:/, '')));
};

/**
 * Keeps the songs to the family: the API answers a device once it has given the passcode (remembered in a cookie),
 * and always answers this computer itself. The page loads for anyone, so it can ask.
 */
export const passcodeGate = ({ passcode, secret, ownAddresses = () => [], now = Date.now }) => {
	const key = token(passcode, secret);
	const tries = new Map();

	const allowed = (request, server) => fromHere(request, server, ownAddresses) || same(cookieOf(request), key);
	const addressOf = (request, server) => server?.requestIP?.(request)?.address || 'unknown';

	const tooMany = address => {
		const seen = tries.get(address);
		if (!seen || now() - seen.since > TRIES_WINDOW_MS) {
			tries.set(address, { count: 1, since: now() });
			return false;
		}
		seen.count++;
		return seen.count > TRIES;
	};

	const slowDown = () => Response.json({ error: 'Too many tries. Wait a minute and try again.' }, { status: 429 });
	const forget = { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax` };

	return {
		allowed,

		/** The passcode's own routes, then a 401 for any other API request from a device that hasn't given it */
		async route(request, server) {
			const url = new URL(request.url);
			// A cookie that doesn't match is a guess, counted like a wrong passcode, and dropped so a device that only
			// holds a stale one goes back to asking
			const unlocking = requestMatch('POST', '/api/unlock', request);
			if (url.pathname.startsWith('/api/') && !unlocking && cookieOf(request) && !allowed(request, server)) {
				if (tooMany(addressOf(request, server))) return slowDown();
				if (requestMatch('GET', '/api/unlock', request)) return Response.json({ locked: true }, { headers: forget });
				return Response.json({ error: 'This studio needs its passcode' }, { status: 401, headers: forget });
			}
			if (requestMatch('GET', '/api/unlock', request)) return Response.json({ locked: !allowed(request, server) });
			if (unlocking) {
				const address = addressOf(request, server);
				if (tooMany(address)) return slowDown();
				const body = await smallBody(request);
				if (body === null) return Response.json({ error: 'That is too much to be a passcode' }, { status: 413 });
				const { passcode: given } = parsed(body);
				if (!same(token(String(given ?? '').trim(), secret), key))
					return Response.json({ error: "That isn't the passcode" }, { status: 403 });
				tries.delete(address);
				const secure = url.protocol === 'https:';
				return Response.json({ locked: false }, { headers: { 'set-cookie': cookieFor(passcode, secret, { secure }) } });
			}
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
