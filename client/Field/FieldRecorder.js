import {
	Button,
	Card,
	Component,
	Content,
	Dialog,
	Input,
	Label,
	Link,
	Notify,
	Toolbar,
	View,
	readStorage,
	styled,
	writeStorage,
} from '@vanilla-bean/components';

import { uploadAudio } from '../api';
import Capture, { openMicrophone } from '../engine/capture';
import { level } from '../engine/Graph';
import { encodeWav } from '../engine/wav';
import { paths } from '../paths';

import { MemoryStore, PhoneStore, sendWaiting } from './store';

const MAX_SECONDS = 300;
const RETRY_MS = 10000;

const Page = styled(
	Component,
	({ colors, fontSize, space }) => `
		display: flex;
		flex-direction: column;
		gap: ${space.md};
		padding-block: ${space.lg};

		& .status {
			text-align: center;
			font-size: ${fontSize.sm};
			color: ${colors.muted};
		}

		& .status.offline {
			color: ${colors.yellow};
		}

		& .big {
			align-self: center;
			width: 9em;
			height: 9em;
			border-radius: 50%;
			font-size: 1.3em;
			flex-direction: column;
		}

		& .big[aria-pressed='true'] {
			background: ${colors.red};
			color: ${colors.white};
		}

		& .meter {
			height: 10px;
			border-radius: 5px;
			background: ${colors.alpha(colors.white, 0.1)};
			overflow: hidden;
		}

		& .meter > div {
			height: 100%;
			width: 0;
			background: ${colors.green};
		}

		& .take {
			display: flex;
			align-items: center;
			gap: ${space.sm};
		}

		& .take .about {
			flex: 1;
			min-width: 0;
		}

		& .take .name {
			font-weight: bold;
		}

		& .take .detail {
			font-size: ${fontSize.sm};
			color: ${colors.muted};
		}

		& .take .sent {
			color: ${colors.green};
		}
	`,
);

const register = entry =>
	fetch('/api/sounds', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(entry),
	});

/**
 * A phone as a field recorder: sounds from anywhere in the yard, kept on the phone and sent to the studio's sound
 * library whenever the Wi-Fi can carry them
 */
export default class FieldRecorder extends View {
	build() {
		document.title = 'Field recorder · adawable';
		this.store = typeof indexedDB === 'undefined' ? new MemoryStore() : new PhoneStore();
		this.urls = new Map();

		new Toolbar({
			variant: 'bar',
			heading: 'Field recorder',
			appendTo: this,
			append: [
				new Link({
					icon: 'arrow-left',
					addClass: 'start',
					variant: 'flat',
					href: `#${paths.songs}`,
					'aria-label': 'All songs',
					tooltip: false,
				}),
			],
		});

		this.status = new Component({ addClass: 'status' });
		this.who = new Input({
			value: readStorage('adawable.singer', ''),
			placeholder: 'Emma',
			onChange: ({ value }) => writeStorage('adawable.singer', value.trim()),
		});
		this.what = new Input({ value: '', placeholder: 'Dog bark, goat, bucket drum...' });
		this.record = new Button({
			addClass: 'big',
			icon: 'microphone',
			textContent: 'Record',
			pressed: false,
			onPointerPress: () => this.toggle(),
		});
		this.fill = new Component();
		this.list = new Component({ style: { display: 'flex', flexDirection: 'column', gap: '8px' } });

		new Content({
			column: 560,
			appendTo: this,
			append: new Page({
				append: [
					this.status,
					new Label('Who is recording?', this.who),
					new Label('What is it?', this.what),
					this.record,
					new Component({ addClass: 'meter', append: this.fill }),
					this.list,
				],
			}),
		});

		const retry = () => this.send();
		window.addEventListener('online', retry);
		window.addEventListener('offline', retry);
		this.timer = setInterval(() => this.waiting && this.send(), RETRY_MS);
		this.addCleanup('field', () => {
			window.removeEventListener('online', retry);
			window.removeEventListener('offline', retry);
			clearInterval(this.timer);
			cancelAnimationFrame(this.animation);
			this.urls.forEach(url => URL.revokeObjectURL(url));
			this.capture?.disconnect();
			this.stream?.getTracks().forEach(track => track.stop());
			this.context?.close();
		});

		this.showTakes().then(() => this.send());
	}

	async open() {
		if (this.capture) return;
		const { stream, context, source } = await openMicrophone();
		Object.assign(this, { stream, context });
		this.analyser = this.context.createAnalyser();
		this.analyser.fftSize = 512;
		source.connect(this.analyser);
		this.capture = await Capture.create(this.context, source, 1);
	}

	async toggle() {
		if (this.recording) return this.finish();
		try {
			await this.open();
		} catch (error) {
			new Notify({ intent: 'danger', content: `Couldn't use the microphone: ${error.message}` });
			return;
		}
		await this.context.resume();
		this.capture.start();
		this.awake = await navigator.wakeLock?.request('screen').catch(() => null);
		this.recording = performance.now();
		this.record.options.pressed = true;
		this.meter();
	}

	meter() {
		this.animation = requestAnimationFrame(() => this.meter());
		const seconds = (performance.now() - this.recording) / 1000;
		this.record.options.textContent = `Stop · ${Math.floor(seconds)}s`;
		this.fill.elem.style.width = `${Math.round(Math.min(1, level(this.analyser) * 1.5) * 100)}%`;
		if (seconds >= MAX_SECONDS) this.finish();
	}

	async finish() {
		cancelAnimationFrame(this.animation);
		this.awake?.release?.();
		this.awake = null;
		this.recording = null;
		this.record.options.pressed = false;
		this.record.options.textContent = 'Record';
		this.fill.elem.style.width = '0';
		const result = this.capture.stop();
		if (!result) return;
		const count = (await this.store.list()).length + 1;
		await this.store.put({
			id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
			name: this.what.options.value.trim() || `Sound ${count}`,
			by: this.who.options.value.trim(),
			blob: encodeWav(result.buffer),
			duration: result.buffer.duration,
			recordedAt: Date.now(),
			status: 'waiting',
		});
		this.what.options.value = '';
		await this.showTakes();
		this.send();
	}

	async send() {
		if (this.sending) return;
		this.sending = true;
		try {
			await sendWaiting(this.store, { upload: uploadAudio, register });
		} finally {
			this.sending = false;
			await this.showTakes();
		}
	}

	async showTakes() {
		const takes = await this.store.list();
		this.waiting = takes.filter(({ status }) => status !== 'sent').length;
		const online = navigator.onLine !== false;
		this.status.elem.classList.toggle('offline', !online || this.waiting > 0);
		let status = online
			? 'Everything is in the studio. Record away!'
			: 'No Wi-Fi right now: recordings stay on this phone until it comes back.';
		if (this.waiting)
			status = `${this.waiting} saved on this phone, waiting for Wi-Fi. Keep this page open and they'll send themselves.`;
		this.status.options.textContent = status;

		this.list.options.content = takes.map(take => {
			if (!this.urls.has(take.id)) this.urls.set(take.id, URL.createObjectURL(take.blob));
			return new Card(
				{ addClass: 'take' },
				new Button({
					icon: 'play',
					variant: 'flat',
					tooltip: `Play ${take.name}`,
					onPointerPress: () => new Audio(this.urls.get(take.id)).play(),
				}),
				new Component({
					addClass: 'about',
					append: [
						new Component({ addClass: 'name', textContent: take.name }),
						new Component({
							addClass: ['detail', take.status === 'sent' ? 'sent' : ''],
							textContent: `${take.duration.toFixed(1)}s · ${take.status === 'sent' ? 'In the studio ✓' : 'Saved on this phone'}`,
						}),
					],
				}),
				new Button({
					icon: 'trash',
					variant: 'flat',
					tooltip: 'Delete from this phone',
					onPointerPress: () => this.remove(take),
				}),
			);
		});
	}

	async remove(take) {
		if (take.status !== 'sent') {
			const confirmed = await Dialog.confirm({
				header: `Delete "${take.name}"?`,
				body: "It hasn't reached the studio yet, so it'll be gone for good.",
				confirmLabel: 'Delete',
				intent: 'danger',
			});
			if (!confirmed) return;
		}
		await this.store.remove(take.id);
		URL.revokeObjectURL(this.urls.get(take.id));
		this.urls.delete(take.id);
		this.showTakes();
	}
}
