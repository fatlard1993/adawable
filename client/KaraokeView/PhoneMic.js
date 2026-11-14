import Capture, { openMicrophone } from '../engine/capture';
import { stepSeconds } from '../engine/music';
import { median } from '../engine/takes';

/**
 * This phone's microphone, recording a take while the studio plays. Every message from the studio says which step is
 * sounding, so the phone can work out where in its recording the song began.
 */
export default class PhoneMic {
	recording = false;

	async open() {
		if (this.capture) return;
		const { stream, context, source } = await openMicrophone({ echoCancellation: true });
		Object.assign(this, { stream, context });
		this.capture = await Capture.create(this.context, source, 1);
	}

	async start() {
		await this.context.resume();
		this.zeros = [];
		this.firstStep = null;
		this.lastStep = undefined;
		this.wrapped = false;
		this.recording = true;
		this.capture.start();
	}

	/** A message from the studio while recording, until the loop first comes round: when, on this phone's clock, the song's first step would have been */
	hear({ playing, step, bpm }) {
		if (!this.recording || !playing || this.wrapped) return;
		if (this.lastStep !== undefined && step < this.lastStep) {
			this.wrapped = true;
			return;
		}
		this.lastStep = step;
		if (this.firstStep === null) this.firstStep = step;
		this.zeros.push(this.context.currentTime - step * stepSeconds(bpm));
	}

	/** Stops and hands back the take, with where the song's first step falls in it; null if the song never played */
	stop() {
		this.recording = false;
		const result = this.capture.stop();
		const zero = median(this.zeros);
		if (!result || zero === null) return null;
		return { buffer: result.buffer, zeroOffset: zero - result.startTime, firstStep: Math.floor(this.firstStep) };
	}

	close() {
		this.capture?.disconnect();
		this.stream?.getTracks().forEach(track => track.stop());
		this.context?.close();
	}
}
