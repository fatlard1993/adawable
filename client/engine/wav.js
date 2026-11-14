/** 16-bit PCM WAV from an AudioBuffer's first two channels */
export const encodeWav = buffer => {
	const channels = Math.min(2, buffer.numberOfChannels);
	const frames = buffer.length;
	const bytes = 44 + frames * channels * 2;
	const view = new DataView(new ArrayBuffer(bytes));
	const text = (offset, value) => [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));

	text(0, 'RIFF');
	view.setUint32(4, bytes - 8, true);
	text(8, 'WAVE');
	text(12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, channels, true);
	view.setUint32(24, buffer.sampleRate, true);
	view.setUint32(28, buffer.sampleRate * channels * 2, true);
	view.setUint16(32, channels * 2, true);
	view.setUint16(34, 16, true);
	text(36, 'data');
	view.setUint32(40, frames * channels * 2, true);

	const data = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel));
	let offset = 44;
	for (let frame = 0; frame < frames; frame++) {
		for (let channel = 0; channel < channels; channel++) {
			const sample = Math.max(-1, Math.min(1, data[channel][frame]));
			view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
			offset += 2;
		}
	}

	return new Blob([view], { type: 'audio/wav' });
};
