import { Code, Component, Dialog, Elem, GET } from '@vanilla-bean/components';
import qrcode from 'qrcode-generator';

/** The squares of a QR code for some text, row by row: true is dark */
export const qrModules = text => {
	const code = qrcode(0, 'M');
	code.addData(text);
	code.make();
	const size = code.getModuleCount();
	return Array.from({ length: size }, (_, row) =>
		Array.from({ length: size }, (__, column) => code.isDark(row, column)),
	);
};

/** A QR code drawn on a canvas, dark on white with the quiet border scanners need */
export const qrCanvas = (text, pixels = 220) => {
	const modules = qrModules(text);
	const border = 4;
	const count = modules.length + border * 2;
	const canvas = new Elem({ tag: 'canvas', role: 'img', 'aria-label': `QR code for ${text}` });
	const ratio = window.devicePixelRatio || 1;
	canvas.elem.width = canvas.elem.height = Math.round(pixels * ratio);
	Object.assign(canvas.elem.style, {
		width: `${pixels}px`,
		height: `${pixels}px`,
		borderRadius: '8px',
		display: 'block',
		margin: '0 auto',
	});
	const context = canvas.elem.getContext('2d');
	if (!context) return canvas;
	const unit = (pixels * ratio) / count;
	context.fillStyle = '#ffffff';
	context.fillRect(0, 0, pixels * ratio, pixels * ratio);
	context.fillStyle = '#000000';
	modules.forEach((row, y) =>
		row.forEach(
			(dark, x) =>
				dark &&
				context.fillRect(
					Math.floor((x + border) * unit),
					Math.floor((y + border) * unit),
					Math.ceil(unit),
					Math.ceil(unit),
				),
		),
	);
	return canvas;
};

/** The family passcode, which the links carry so a scanned phone is let in without typing it */
const familyPasscode = async () => (await GET('/api/passcode', { cache: false })).body?.passcode || '';

/** Addresses a phone on the home network opens for a page here: the secure ones when there are, so mics work */
export const phoneLinks = async path => {
	const [result, passcode] = await Promise.all([GET('/api/address', { cache: false }), familyPasscode()]);
	const { addresses = [], port = location.port, securePort } = result.body || {};
	const where = addresses.length ? addresses : [location.hostname];
	const unlock = passcode ? `?unlock=${encodeURIComponent(passcode)}` : '';
	return where.map(address =>
		securePort ? `https://${address}:${securePort}/${unlock}#${path}` : `http://${address}:${port}/${unlock}#${path}`,
	);
};

/** Where a phone, tablet or TV on the home network opens a page here: a QR code to scan and the address */
export const showOnScreen = async (path, { sing = true } = {}) => {
	const [links, passcode] = await Promise.all([phoneLinks(path), familyPasscode()]);
	new Dialog({
		header: 'Open on a phone or tablet',
		size: 'fit',
		body: [
			new Component({ tag: 'p', textContent: 'Point the camera at this, on a phone or tablet on the same Wi-Fi:' }),
			qrCanvas(links[0]),
			new Component({
				tag: 'p',
				textContent:
					'Or type the address (a TV browser works too). It carries the family passcode, so keep it in the family:',
			}),
			...links.map(link => new Code({ code: link, language: 'url', copyButton: true })),
			...(passcode
				? [new Component({ tag: 'p', textContent: `A device that asks for the family passcode: ${passcode}` })]
				: []),
			new Component({
				tag: 'p',
				textContent: `It shows the words and follows along whenever this computer plays.${sing ? ' Press "Sing on this phone" there to record your voice into the song.' : ''}`,
			}),
			new Component({
				tag: 'p',
				textContent:
					"The first time, the phone warns the connection isn't private: it's this computer's own certificate. Tap Advanced (or Show details) and carry on.",
			}),
		],
		buttons: ['Close'],
		onButtonPress: ({ closeDialog }) => closeDialog(),
	});
};
