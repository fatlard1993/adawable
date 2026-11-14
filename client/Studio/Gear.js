import { readStorage, writeStorage } from '@vanilla-bean/components';

import { parseMessage } from '../engine/midi';

const STORAGE_KEY = 'adawable.gear';

const DEFAULTS = { audioInput: '', audioOutput: '', midiInput: 'all', midiOutput: '', clock: false, offsetMs: 0 };

/**
 * The hardware on this computer: an audio interface in and out, MIDI controllers and synths. Settings are this
 * machine's, so they live in the browser rather than in the song.
 */
export default class Gear extends EventTarget {
	settings = { ...DEFAULTS, ...readStorage(STORAGE_KEY, {}) };
	midi = null;
	midiError = '';
	stream = null;

	set(changes) {
		const inputChanged = 'audioInput' in changes && changes.audioInput !== this.settings.audioInput;
		Object.assign(this.settings, changes);
		writeStorage(STORAGE_KEY, this.settings);
		if ('midiInput' in changes) this.listen();
		if (inputChanged && this.stream) this.closeInput();
		this.dispatchEvent(new CustomEvent('change', { detail: changes }));
	}

	async initMidi() {
		if (!navigator.requestMIDIAccess) {
			this.midiError = 'This browser has no MIDI. Chrome and Edge do.';
			return;
		}
		try {
			// eslint-disable-next-line compat/compat -- guarded above: browsers without it get midiError
			this.midi = await navigator.requestMIDIAccess();
			this.midi.onstatechange = () => {
				this.listen();
				this.dispatchEvent(new Event('devices'));
			};
			this.listen();
		} catch (error) {
			this.midiError = `MIDI was blocked: ${error.message}`;
		}
	}

	get midiInputs() {
		return this.midi ? [...this.midi.inputs.values()] : [];
	}

	get midiOutputs() {
		return this.midi ? [...this.midi.outputs.values()] : [];
	}

	get midiOut() {
		return this.midiOutputs.find(({ id }) => id === this.settings.midiOutput) || null;
	}

	listen() {
		const { midiInput } = this.settings;
		for (const input of this.midiInputs) {
			const wanted = midiInput === 'all' || midiInput === input.id;
			input.onmidimessage = wanted
				? ({ data }) => this.dispatchEvent(new CustomEvent('midi', { detail: parseMessage(data) }))
				: null;
		}
	}

	/** The interface's input, asked for once; every channel it offers, unprocessed */
	async openInput() {
		if (this.stream?.active) return this.stream;
		if (!navigator.mediaDevices?.getUserMedia) {
			throw new Error(
				'this page needs to be opened at localhost (or the secure address) for the browser to share an input',
			);
		}
		const { audioInput } = this.settings;
		this.stream = await navigator.mediaDevices.getUserMedia({
			audio: {
				deviceId: audioInput ? { exact: audioInput } : undefined,
				channelCount: { ideal: 32 },
				echoCancellation: false,
				noiseSuppression: false,
				autoGainControl: false,
				latency: { ideal: 0 },
			},
		});
		this.dispatchEvent(new Event('input'));
		return this.stream;
	}

	get inputLatency() {
		return this.stream?.getAudioTracks()[0]?.getSettings().latency || 0;
	}

	closeInput() {
		this.stream?.getTracks().forEach(track => track.stop());
		this.stream = null;
		this.dispatchEvent(new Event('input'));
	}

	async audioDevices() {
		const devices = await navigator.mediaDevices.enumerateDevices();
		return {
			inputs: devices.filter(({ kind }) => kind === 'audioinput'),
			outputs: devices.filter(({ kind }) => kind === 'audiooutput'),
		};
	}

	static get canPickOutput() {
		return typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;
	}

	destroy() {
		for (const input of this.midiInputs) input.onmidimessage = null;
		if (this.midi) this.midi.onstatechange = null;
		this.closeInput();
	}
}
