const cache = new Map();

/** A recording's loudness in buckets, for drawing its waveform */
export const peaks = (id, buffer, buckets = 400) => {
	const key = `${id}:${buckets}`;
	if (cache.has(key)) return cache.get(key);
	const data = buffer.getChannelData(0);
	const size = Math.max(1, Math.floor(data.length / buckets));
	const result = [];
	for (let bucket = 0; bucket < buckets; bucket++) {
		let peak = 0;
		for (let i = bucket * size; i < (bucket + 1) * size && i < data.length; i++)
			peak = Math.max(peak, Math.abs(data[i]));
		result.push(peak);
	}
	cache.set(key, result);
	return result;
};
