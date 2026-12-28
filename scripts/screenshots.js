// The docs' screenshots, taken from a throwaway studio of made-up songs in Chrome. It keeps its data in a temporary
// folder, and nothing of this computer shows: its address, name and passcode, its sound and MIDI gear, and any
// ElevenLabs key are all kept from the page, and a shot that shows one of them fails instead of being saved.
//
//   bun run screenshots                every shot, into docs/
//   bun run screenshots studio gear    only the shots named
import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';

import puppeteer from 'puppeteer-core';

import { lanAddresses } from '../server/live';

import {
	ALBUM,
	FIELD_RECORDINGS,
	MADE_UP,
	OTHER_SONGS,
	SOUNDS,
	arcadeSong,
	stringWav,
	sungSong,
} from './screenshotScene';

const ROOT = path.join(import.meta.dir, '..');
const DOCS = path.join(ROOT, 'docs');
const AT_ONCE = 4;
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const CHROMES = [
	process.env.CHROME,
	'/usr/bin/google-chrome',
	'/usr/bin/chromium',
	'/usr/bin/chromium-browser',
	'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

// Where things sit in the studio's timeline, which is a canvas: nothing in it can be asked where it is
const LANES_LEFT = 248;
const BAR = 104;
const ROW = 76;

const wanted = process.argv.slice(2);
const folder = await mkdtemp(path.join(os.tmpdir(), 'adawable-screenshots-'));
const data = path.join(folder, 'data');

const freePort = async () => {
	const probe = Bun.serve({ port: 0, fetch: () => new Response() });
	const { port } = probe;

	await probe.stop(true);

	return port;
};

const startStudio = async () => {
	const port = await freePort();
	const { ELEVENLABS_API_KEY: _, ...env } = process.env;
	const server = Bun.spawn(
		[
			...['bun', 'server/index.js', '--data', data, '--port', String(port)],
			...['--securePort=0', '--backupHour=-1', '--generateSeconds=0'],
		],
		{
			cwd: ROOT,
			env: { ...env, NODE_ENV: 'production', HOME: folder, XDG_CONFIG_HOME: folder },
			stdout: 'ignore',
			stderr: 'inherit',
		},
	);
	const url = `http://localhost:${port}`;

	for (let tries = 0; tries < 50; tries++) {
		if (await fetch(url).catch(() => null)) return { url, stop: () => (server.kill(), server.exited) };
		await Bun.sleep(100);
	}

	server.kill();
	throw new Error("The studio didn't start");
};

/** Two nights of backups, for the Backup menu to list */
const writeBackups = async () => {
	await mkdir(path.join(data, 'backups'), { recursive: true });
	for (const [day, songs] of [
		[20, 3],
		[21, 4],
	]) {
		const snapshot = {
			made: Date.UTC(2026, 10, day, 11),
			songs: Object.fromEntries(Array.from({ length: songs }, (_, id) => [id, { name: 'x'.repeat(90_000) }])),
			files: [],
		};

		await writeFile(path.join(data, 'backups', `adawable-2026-11-${day}.json`), JSON.stringify(snapshot));
	}
};

/** Gear as a studio might have it, in place of this computer's own */
const pretendGear = () => {
	const device = (kind, deviceId, label) => ({ kind, deviceId, label, groupId: '' });
	const port = (id, name) => [id, { id, name, manufacturer: '', send() {} }];

	MediaDevices.prototype.enumerateDevices = async () => [
		device('audioinput', 'interface', 'USB audio interface'),
		device('audiooutput', 'speakers', 'Studio speakers'),
	];
	navigator.requestMIDIAccess = async () => ({
		inputs: new Map([port('circuit-in', 'Circuit')]),
		outputs: new Map([port('circuit-out', 'Circuit')]),
	});
};

/** What the studio would answer about this computer, answered with the made-up one */
const PRETEND_ANSWERS = {
	'/api/address': { addresses: [MADE_UP.address], port: MADE_UP.port, securePort: MADE_UP.securePort },
	'/api/passcode': { passcode: MADE_UP.passcode },
	'/api/generate': { ready: true, left: 276, budget: 300, loopSeconds: [3, 60] },
};

const studio = await startStudio();
let browser;

let cleaning;

// Once: an interrupt closes the browser, and the shot that breaks gets here too
const cleanUp = () =>
	(cleaning ??= (async () => {
		await browser?.close();
		await studio.stop();
		await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
	})());

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => cleanUp().finally(() => process.exit(1)));

try {
	await writeBackups();

	const microphone = path.join(folder, 'string.wav');

	await Bun.write(microphone, stringWav());
	browser = await puppeteer.launch({
		executablePath: CHROMES.find(candidate => candidate && Bun.file(candidate).size),
		userDataDir: path.join(folder, 'chrome'),
		env: { ...process.env, TMPDIR: folder, TZ: 'UTC' },
		pipe: true,
		args: [
			'--lang=en-US',
			'--mute-audio',
			'--autoplay-policy=no-user-gesture-required',
			'--use-fake-ui-for-media-stream',
			'--use-fake-device-for-media-stream',
			`--use-file-for-fake-audio-capture=${microphone}`,
			// The studio's page keeps playing, and telling the phones where it is, while a phone's page is in front
			'--disable-renderer-backgrounding',
			'--disable-backgrounding-occluded-windows',
			'--disable-background-timer-throttling',
		],
	});

	const send = async (route, body) => {
		const response = await fetch(`${studio.url}${route}`, {
			method: 'POST',
			...(body instanceof Blob
				? { body }
				: { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
		});

		if (!response.ok) throw new Error(`${route}: ${response.status} ${await response.text()}`);

		return (await response.json()).id;
	};
	const saveRecording = blob => send('/api/audio', blob);

	const saveAlbum = async () => {
		const [first, ...rest] = await Promise.all([
			sungSong(saveRecording).then(song => send('/api/songs', song)),
			...OTHER_SONGS.map(song => send('/api/songs', song)),
		]);

		return [first, await send('/api/albums', { ...ALBUM, songIds: [first, ...rest] })];
	};
	const [[sung, album], arcade] = await Promise.all([
		saveAlbum(),
		send('/api/songs', arcadeSong()),
		...SOUNDS.map(async ({ wav, ...sound }) => send('/api/sounds', { ...sound, audioId: await saveRecording(wav()) })),
	]);

	const passcode = (await Bun.file(path.join(data, 'passcode')).text()).trim();
	const secrets = [...lanAddresses(), os.hostname(), os.userInfo().username, passcode].map(
		secret => new RegExp(`(?<![\\w.])${secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.])`, 'i'),
	);

	const openPage = async (viewport = DESKTOP) => {
		const page = await (await browser.createBrowserContext()).newPage();

		page.setDefaultTimeout(10_000);
		await page.setViewport(viewport);
		await page.evaluateOnNewDocument(pretendGear);
		await page.setRequestInterception(true);
		page.on('request', request => {
			const { origin, pathname } = new URL(request.url());
			const answer = PRETEND_ANSWERS[pathname];

			if (request.url().startsWith('http') && origin !== studio.url) return request.abort();
			if (pathname.startsWith('/api/generate/')) return request.abort();
			if (answer) return request.respond({ contentType: 'application/json', body: JSON.stringify(answer) });

			return request.continue();
		});
		page.on('pageerror', error => console.error(`A page failed: ${error.message}`));

		return page;
	};

	const openRoute = async (route, { viewport, arcadeMode = false } = {}) => {
		const page = await openPage(viewport);

		if (arcadeMode) await page.evaluateOnNewDocument(() => localStorage.setItem('adawable.arcade', 'true'));
		await page.goto(`${studio.url}/#${route}`, { waitUntil: 'networkidle2' });
		await page.evaluate(() => document.fonts.ready);
		await Bun.sleep(300);

		return page;
	};

	/** Presses the button, menu item or link that reads `text`, or that `text` names when it is only an icon */
	const press = async (page, text, scope = 'body') => {
		const find = () =>
			page.evaluateHandle(
				(wantedText, within) =>
					[...document.querySelectorAll(within)]
						.flatMap(each => [...each.querySelectorAll('button, a, [role="menuitem"]')])
						.findLast(
							each =>
								each.checkVisibility() &&
								[each.textContent.trim(), each.getAttribute('aria-label')].some(name => name?.startsWith(wantedText)),
						),
				text,
				scope,
			);

		// The page can redraw between finding a button and clicking it, which clicks nothing
		for (let tries = 1; ; tries++) {
			try {
				const button = (await find()).asElement();

				if (!button) throw new Error(`Nothing to press reads "${text}"`);
				await button.click();
				break;
			} catch (error) {
				if (tries === 20) throw error;
				await Bun.sleep(250);
			}
		}

		await Bun.sleep(300);
	};

	/** A point in the timeline: `bar` counts from 1 and `row` from the top track */
	const lane = async (page, bar, row) => {
		const top = await page.$eval('.lanes:not(.ruler)', lanes => lanes.getBoundingClientRect().top);

		return [LANES_LEFT + (bar - 1) * BAR, top + (row + 0.6) * ROW];
	};

	const until = (page, test, ...args) => page.waitForFunction(test, {}, ...args);

	/** The page's picture, once nothing of this computer is in it */
	const picture = async (page, options) => {
		const shown = await page.evaluate(() =>
			[
				document.documentElement.outerHTML,
				...[...document.querySelectorAll('input, textarea, select')].map(field => field.value),
			].join('\n'),
		);
		const secret = secrets.find(each => each.test(shown));

		if (secret) throw new Error(`The page shows something of this computer's own: ${secret}`);

		await page.evaluate(() =>
			Promise.all(
				document
					.getAnimations()
					.filter(({ effect }) => effect.getComputedTiming().endTime !== Infinity)
					.map(({ finished }) => finished.catch(() => {})),
			),
		);

		return page.screenshot(options);
	};

	const boxOf = async (page, selector, margin = 0) => {
		const { x, y, width, height } = await (await page.$(selector)).boundingBox();

		return { x: x - margin, y: y - margin, width: width + margin * 2, height: height + margin * 2 };
	};

	/** Phones side by side on one dark sheet */
	const phones = async screens => {
		const page = await openPage({ width: screens.length * (PHONE.width + 24) + 24, height: PHONE.height + 48 });

		await page.setContent(
			`<body style="margin:0;padding:24px;display:flex;gap:24px;background:#111">${screens
				.map(
					screen =>
						`<img style="border-radius:22px;outline:1px solid #444" width="${PHONE.width}" height="${PHONE.height}" src="data:image/png;base64,${Buffer.from(screen).toString('base64')}">`,
				)
				.join('')}</body>`,
		);

		return page.screenshot();
	};

	/** The studio, with the clip at `bar` on `row` open below when they're given */
	const openStudio = async (open, { bar, row, id = sung, ...options } = {}) => {
		const page = await open(`/songs/${id}`, options);

		await page.waitForSelector('.lanes');
		if (bar) await page.mouse.click(...(await lane(page, bar, row)));

		return page;
	};

	/** Moves the playhead to the verse, where the singing starts */
	const toTheVerse = async page => {
		const { y } = await boxOf(page, '.ruler');

		await page.mouse.click(LANES_LEFT + 2 * BAR + 4, y + 36);
	};

	const dialogShot = async (page, selector = 'dialog[open]') => {
		await page.waitForSelector(selector);
		await page.mouse.move(0, 0);
		await Bun.sleep(400);

		return picture(page, { clip: await boxOf(page, selector) });
	};

	/** The timeline alone, from its sections down to its last track */
	const timelineShot = async page => {
		const { y } = await boxOf(page, '.ruler');

		return picture(page, { clip: { x: 0, y, width: DESKTOP.width, height: 50 + 5 * ROW } });
	};

	/** Waits for the song's first line to be about half sung */
	const singing = page =>
		until(page, () => {
			const line = document.querySelector('.current');

			return line?.textContent.startsWith('Thump') && Number.parseFloat(line.style.getPropertyValue('--sung')) > 45;
		});

	// Each is given `open`, whose pages close once the picture is taken
	const shots = {
		'song-list': async open => picture(await open('/songs')),

		album: async open =>
			picture(await open(`/albums/${album}`), { clip: { x: 0, y: 0, width: DESKTOP.width, height: 380 } }),

		// A melody open below the timeline
		studio: async open => picture(await openStudio(open, { bar: 4, row: 3 })),

		// The drum grid, and how hard each hit lands
		beat: async open => {
			const page = await openStudio(open, { bar: 4, row: 0, viewport: { ...DESKTOP, height: 1000 } });
			const y = await page.$eval('.loudness', strip => strip.parentElement.getBoundingClientRect().top);

			return picture(page, { clip: { x: 0, y, width: DESKTOP.width, height: 1000 - y - 24 } });
		},

		// A sung take up close: its cuts, its fade, and the other passes round the loop
		recording: async open => picture(await openStudio(open, { bar: 4, row: 4 })),

		// The melody's volume drawn across the song
		lines: async open => {
			const page = await openStudio(open);

			await (await page.$$('.fa-chart-line'))[3].click();
			await press(page, 'Volume line');
			await page.mouse.move(0, 0);
			await Bun.sleep(300);

			return timelineShot(page);
		},

		sections: async open => {
			const page = await openStudio(open);
			const { y } = await boxOf(page, '.ruler');

			await page.mouse.click(LANES_LEFT + 7 * BAR, y + 10, { button: 'right' });
			await page.waitForSelector('[role="menuitem"]');
			for (let down = 0; down < 2; down++) await page.keyboard.press('ArrowDown');
			await Bun.sleep(300);

			return timelineShot(page);
		},

		effects: async open => {
			const page = await openStudio(open, { viewport: { width: 1100, height: 1300 } });

			await press(page, '🎤 Maya');
			await press(page, 'Crunch');
			await press(page, 'Auto-tune');

			// From the amp's presets down: above them are the track's name, color and mixer
			const { x, width } = await boxOf(page, 'dialog[open]');
			const [top, bottom] = await page.$eval('dialog[open]', dialog => [
				dialog.querySelector('.chips').previousElementSibling.getBoundingClientRect().top,
				[...dialog.querySelectorAll('.note')].at(-1).nextElementSibling.getBoundingClientRect().bottom,
			]);

			return picture(page, { clip: { x, y: top - 12, width, height: bottom - top + 24 } });
		},

		tuner: async open => {
			const page = await openStudio(open);

			await press(page, 'Tuner');
			await until(page, () => document.querySelector('.note.tuned'));

			return dialogShot(page);
		},

		gear: async open => {
			const page = await openStudio(open, { viewport: { width: 1100, height: 1000 } });

			await press(page, 'Your gear');
			await press(page, 'Turn on the input');
			await until(page, () => document.querySelector('.fill'));

			return dialogShot(page);
		},

		cover: async open => {
			const page = await openStudio(open, { viewport: { width: 1100, height: 1000 } });

			await press(page, 'Draw a cover');

			return dialogShot(page);
		},

		sounds: async open => {
			const page = await openStudio(open);

			await press(page, 'Sounds:');
			await page.waitForSelector('dialog[open] .sound');
			await page.type('dialog[open] input', 'a choir going ooh');

			return dialogShot(page);
		},

		backups: async open => {
			const page = await open('/songs');

			await press(page, 'Backup');

			return picture(page, { clip: { x: 640, y: 0, width: 800, height: 330 } });
		},

		karaoke: async open => {
			const page = await openStudio(open);

			await press(page, 'Karaoke');
			await press(page, 'Sing', '.controls');
			await singing(page);

			return picture(page);
		},

		// How a phone gets in, by a made-up address and passcode
		join: async open => {
			const page = await openStudio(open, { viewport: { width: 1100, height: 1000 } });

			await press(page, 'Karaoke');
			await press(page, 'Phone or tablet');
			await page.waitForSelector('dialog[open]:not(.karaoke-stage) canvas');

			return dialogShot(page, 'dialog[open]:not(.karaoke-stage)');
		},

		// The words, the pads and the field recorder, each on a phone, while the studio plays
		phones: async open => {
			// The song goes to a phone's pads when they say hello, so the computer has it open first
			const computer = await openStudio(open);
			const [words, pads, field] = await Promise.all([
				open(`/songs/${sung}/karaoke`, { viewport: PHONE }),
				open(`/songs/${sung}/pads`, { viewport: PHONE }),
				open('/field', { viewport: PHONE }),
			]);

			await pads.waitForSelector('.pad');

			const [who, what] = await field.$$('input');

			await who.type(FIELD_RECORDINGS.by);
			for (const [index, name] of FIELD_RECORDINGS.names.entries()) {
				await what.type(name);
				await press(field, 'Record');
				await Bun.sleep(1200);
				await press(field, 'Stop');
				await until(field, count => document.querySelectorAll('.sent').length === count, index + 1);
			}

			await computer.bringToFront();
			await toTheVerse(computer);
			await computer.keyboard.press('Space');
			await singing(words);

			const wordsShot = await picture(words);

			await (await pads.$$('.pad'))[1].hover();
			await pads.mouse.down();
			await Bun.sleep(200);

			return phones([wordsShot, await picture(pads), await picture(field)]);
		},

		arcade: async open => picture(await openStudio(open, { id: arcade, arcadeMode: true })),

		'arcade-kinds': async open => {
			const page = await open('/songs', { arcadeMode: true });

			await press(page, 'New song');

			return dialogShot(page);
		},
	};

	const takeShot = async name => {
		const started = performance.now();
		const opened = [];
		const open = async (...asked) => {
			const page = await openRoute(...asked);

			opened.push(page.browserContext());

			return page;
		};

		await Bun.write(path.join(DOCS, `${name}.png`), await shots[name](open));
		await Promise.all(opened.map(context => context.close()));
		console.log(`docs/${name}.png (${((performance.now() - started) / 1000).toFixed(1)}s)`);
	};

	const unknown = wanted.filter(name => !shots[name]);

	if (unknown.length)
		throw new Error(`No shot called ${unknown.join(', ')}. The shots: ${Object.keys(shots).join(', ')}`);

	// The field recorder adds to the library another shot shows, and hears time pass, so the phones go last and alone
	const taking = Object.keys(shots).filter(name => !wanted.length || wanted.includes(name));
	const together = taking.filter(name => name !== 'phones');

	await Promise.all(
		Array.from({ length: AT_ONCE }, async () => {
			while (together.length) await takeShot(together.shift());
		}),
	);
	if (taking.includes('phones')) await takeShot('phones');
} finally {
	await cleanUp();
}
