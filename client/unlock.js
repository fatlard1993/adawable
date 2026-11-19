import { Button, Component, Input, styled } from '@vanilla-bean/components';

const Screen = styled(
	Component,
	({ space }) => `
		display: grid;
		place-items: center;
		min-height: 100vh;
		padding: ${space.lg};

		& .card {
			display: grid;
			gap: ${space.md};
			text-align: center;
			max-width: 32em;
		}

		& form {
			display: flex;
			gap: ${space.sm};
			justify-content: center;
			flex-wrap: wrap;
		}

		& input {
			font-size: 1.6em;
			width: 7em;
			text-align: center;
			letter-spacing: 0.2em;
		}
	`,
);

const unlock = async passcode => {
	const response = await fetch('/api/unlock', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ passcode }),
	});
	const body = await response.json().catch(() => ({}));
	return { ok: response.ok, error: body.error };
};

/**
 * Lets this device into the studio. A link from a QR code carries the passcode and is let in without a word;
 * otherwise, when the studio says it's locked, the passcode is asked for once and remembered.
 * Answers once the device is in, or when the studio can't be reached (the field recorder works offline).
 */
export const letIn = async () => {
	const params = new URLSearchParams(location.search);
	if (params.has('unlock')) {
		await unlock(params.get('unlock')).catch(() => {});
		params.delete('unlock');
		const search = params.toString();
		history.replaceState(null, '', `${location.pathname}${search ? `?${search}` : ''}${location.hash}`);
	}
	const status = await fetch('/api/unlock')
		.then(response => response.json())
		.catch(() => null);
	if (!status?.locked) return;

	await new Promise(resolve => {
		const message = new Component({ tag: 'p', textContent: '' });
		const field = new Input({
			type: 'text',
			inputmode: 'numeric',
			autocomplete: 'off',
			'aria-label': 'Family passcode',
			placeholder: '······',
		});
		const screen = new Screen({ appendTo: document.body });
		const form = new Component({
			tag: 'form',
			append: [field, new Button({ type: 'submit', textContent: 'Come in' })],
		});
		form.elem.addEventListener('submit', async event => {
			event.preventDefault();
			const result = await unlock(field.options.value);
			if (result.ok) {
				screen.destroy();
				resolve();
				return;
			}
			message.elem.textContent = result.error || "That didn't work. Try again.";
		});
		screen.options.content = new Component({
			addClass: 'card',
			append: [
				new Component({ tag: 'h1', textContent: '🔒 The family passcode, please' }),
				new Component({
					tag: 'p',
					textContent: 'A grown-up can find it on the studio computer, under the QR code when sharing to a phone.',
				}),
				form,
				message,
			],
		});
	});
};
