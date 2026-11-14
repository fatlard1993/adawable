import { Notify } from '@vanilla-bean/components';
import { noteToVoice } from '../engine/midi';
import { findTrack } from '../engine/song';

/** The gear on this computer: MIDI in and out, the audio interface, where sound goes */
export default {
	applyMidi() {
		this.engine.midiOut = this.gear.midiOut;
		this.engine.clock = this.gear.settings.clock;
	},

	async applyOutput() {
		const { audioOutput } = this.gear.settings;
		try {
			await this.engine.context.setSinkId?.(audioOutput || '');
		} catch (error) {
			new Notify({ intent: 'warning', content: `Couldn't switch speakers: ${error.message}` });
		}
	},

	/** The interface's input, wired into the engine; asks for permission the first time */
	async openInput() {
		const stream = await this.gear.openInput();
		if (this.engine.input?.source.mediaStream !== stream) this.engine.setInput(stream);
		this.arrangement.renderHeaders();
		return stream;
	},

	async toggleTrackFlag(track, flag) {
		if (!track[flag]) {
			try {
				await this.openInput();
			} catch (error) {
				new Notify({ intent: 'danger', content: `Couldn't open the audio input: ${error.message}` });
				return;
			}
		}
		track[flag] = !track[flag];
		this.engine.routeInputs();
		this.arrangement.renderHeaders();
	},

	onMidi(message) {
		this.transport?.flashMidi();
		if (message.type !== 'noteon' && message.type !== 'noteoff') return;
		const key = `midi:${message.channel}:${message.note}`;
		if (message.type === 'noteoff') {
			if (this.heldNotes.has(key)) this.endNote(key);
			return;
		}
		const track = findTrack(this.song, this.selection.trackId);
		if (!track || track.kind === 'audio') return;
		this.engine.resume();
		this.startNote(key, track, track.kind === 'drums' ? noteToVoice(message.note) : message.note, message.velocity);
	},
};
