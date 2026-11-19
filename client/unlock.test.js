import { afterEach, describe, expect, test } from 'bun:test';

import { waitFor } from './testing/helpers';
import { letIn } from './unlock';

const visit = url => window.happyDOM.setURL(url);

afterEach(() => {
	document.body.innerHTML = '';
	visit('about:blank');
});

const studio = ({ locked, passcode = '135790' }) => {
	const asked = [];
	global.fetch = async (url, options = {}) => {
		const given = options.body && JSON.parse(options.body).passcode;
		asked.push(given ?? String(url));
		if (options.method === 'POST') {
			if (given === passcode) locked = false;
			return Response.json(locked ? { error: "That isn't the passcode" } : { locked }, { status: locked ? 403 : 200 });
		}
		return Response.json({ locked });
	};
	return asked;
};

describe('letting a device in', () => {
	test('an open studio, or one out of reach, lets the page start at once', async () => {
		studio({ locked: false });
		await letIn();
		global.fetch = async () => {
			throw new Error('offline');
		};
		await letIn();
		expect(document.body.textContent).toBe('');
	});

	test('a link carrying the passcode gets in without a word, and the passcode leaves the address', async () => {
		const asked = studio({ locked: true });
		visit('https://192.168.1.20:8037/?unlock=135790#/songs/s1/karaoke');
		await letIn();
		expect(asked[0]).toBe('135790');
		expect(location.search).toBe('');
		expect(location.hash).toBe('#/songs/s1/karaoke');
	});

	const type = (field, text) => {
		field.value = text;
		field.dispatchEvent(new Event('input', { bubbles: true }));
	};

	test('otherwise it asks, says when it is wrong, and goes once it is right', async () => {
		studio({ locked: true });
		let inside = false;
		letIn().then(() => (inside = true));
		await waitFor(() => document.querySelector('form'));
		expect(document.body.textContent).toContain('family passcode');
		const field = document.querySelector('input');
		const form = document.querySelector('form');
		type(field, '000000');
		form.dispatchEvent(new Event('submit', { cancelable: true }));
		await waitFor(() => document.body.textContent.includes("isn't the passcode"));
		type(field, '135790');
		form.dispatchEvent(new Event('submit', { cancelable: true }));
		await waitFor(() => inside);
		expect(document.querySelector('form')).toBeNull();
	});
});
