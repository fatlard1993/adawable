/** A stand-in for Web Audio in tests: every node connects and every parameter takes automation */
const param = (value = 0) => ({
	value,
	setValueAtTime() {},
	exponentialRampToValueAtTime() {},
	linearRampToValueAtTime() {},
	setTargetAtTime() {},
	cancelScheduledValues() {},
});

const node = extra => ({
	connect: target => target,
	disconnect() {},
	start() {},
	stop() {},
	gain: param(1),
	frequency: param(440),
	detune: param(),
	Q: param(1),
	pan: param(),
	playbackRate: param(1),
	delayTime: param(),
	threshold: param(),
	ratio: param(),
	fftSize: 256,
	getFloatTimeDomainData(data) {
		data.fill(0.25);
	},
	...extra,
});

const buffer = (channels, length, sampleRate) => ({
	numberOfChannels: channels,
	length,
	sampleRate,
	duration: length / sampleRate,
	data: Array.from({ length: channels }, () => new Float32Array(length)),
	getChannelData(channel) {
		return this.data[channel];
	},
});

export class FakeAudioContext {
	currentTime = 0;
	sampleRate = 8000;
	state = 'running';
	destination = node();
	created = 0;

	resume() {}
	close() {}

	createBuffer(channels, length, sampleRate) {
		return buffer(channels, length, sampleRate);
	}

	async decodeAudioData() {
		return buffer(1, 8000, 8000);
	}
}

for (const kind of [
	'Gain',
	'Oscillator',
	'BiquadFilter',
	'BufferSource',
	'Convolver',
	'Delay',
	'DynamicsCompressor',
	'Analyser',
	'StereoPanner',
	'ChannelSplitter',
	'ChannelMerger',
	'MediaStreamSource',
	'WaveShaper',
]) {
	FakeAudioContext.prototype[`create${kind}`] = function () {
		this.created++;
		return node();
	};
}

export class FakeOfflineAudioContext extends FakeAudioContext {
	constructor(channels, length, sampleRate) {
		super();
		this.length = length;
		this.sampleRate = sampleRate;
	}

	async startRendering() {
		return buffer(2, this.length, this.sampleRate);
	}
}
