const PROCESSOR = `
class Capture extends AudioWorkletProcessor {
	constructor() {
		super();
		this.recording = false;
		this.port.onmessage = ({ data }) => (this.recording = data === 'start');
	}

	process([input]) {
		if (this.recording && input.length) {
			this.port.postMessage({ frame: currentFrame, channels: input.map(channel => channel.slice()) });
		}
		return true;
	}
}
registerProcessor('adawable-capture', Capture);
`;

const loaded = new WeakMap();

const load = context => {
	if (!loaded.has(context)) {
		const url = URL.createObjectURL(new Blob([PROCESSOR], { type: 'application/javascript' }));
		loaded.set(context, context.audioWorklet.addModule(url));
	}
	return loaded.get(context);
};

/** Records raw samples from a node, with the context time of the first one, for lossless takes that line up */
export default class Capture {
	static async create(context, source, channels = 1) {
		await load(context);
		const node = new AudioWorkletNode(context, 'adawable-capture', {
			numberOfInputs: 1,
			numberOfOutputs: 1,
			outputChannelCount: [1],
			channelCount: channels,
			channelCountMode: 'explicit',
		});
		const silent = context.createGain();
		silent.gain.value = 0;
		source.connect(node);
		node.connect(silent).connect(context.destination);
		return new Capture(context, node, channels, silent);
	}

	constructor(context, node, channels, silent) {
		this.context = context;
		this.node = node;
		this.silent = silent;
		this.channels = channels;
		this.chunks = [];
		node.port.onmessage = ({ data }) => {
			if (this.startFrame === undefined) this.startFrame = data.frame;
			this.chunks.push(data.channels);
		};
	}

	start() {
		this.chunks = [];
		this.startFrame = undefined;
		this.node.port.postMessage('start');
	}

	/** Stops and hands back the take as an AudioBuffer, and when its first sample was heard */
	stop() {
		this.node.port.postMessage('stop');
		const length = this.chunks.reduce((total, chunk) => total + chunk[0].length, 0);
		if (!length) return null;
		const buffer = new AudioBuffer({ numberOfChannels: this.channels, length, sampleRate: this.context.sampleRate });
		for (let channel = 0; channel < this.channels; channel++) {
			const data = buffer.getChannelData(channel);
			let offset = 0;
			for (const chunk of this.chunks) {
				data.set(chunk[channel] || chunk[0], offset);
				offset += chunk[0].length;
			}
		}
		this.chunks = [];
		return { buffer, startTime: this.startFrame / this.context.sampleRate };
	}

	disconnect() {
		this.node.disconnect();
		this.silent.disconnect();
		this.node.port.onmessage = null;
	}
}

/** This device's own microphone, raw, in a context of its own; phones only lend it to a secure page */
export const openMicrophone = async ({ echoCancellation = false } = {}) => {
	if (!navigator.mediaDevices?.getUserMedia)
		throw new Error('Open this page from the QR code: phones only lend their microphone to a secure page');
	const stream = await navigator.mediaDevices.getUserMedia({
		audio: { echoCancellation, noiseSuppression: false, autoGainControl: true },
	});
	const context = new AudioContext();
	return { stream, context, source: context.createMediaStreamSource(stream) };
};
