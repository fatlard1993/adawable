const MAGIC = 'ADAW';
const VERSION = 1;

/** Every recording a song uses, takes included */
export const recordingIds = song => [
	...new Set(
		song.tracks
			.flatMap(track => [
				...track.clips.flatMap(clip => [clip.audio?.id, ...(clip.takes || []).map(({ id }) => id)]),
				track.sample?.audioId,
				...Object.values(track.pads || {}).map(pad => pad?.audioId),
			])
			.filter(Boolean),
	),
];

/** Points a song's clips at new recording ids, after they were stored again elsewhere */
export const remapRecordings = (song, ids) => {
	for (const track of song.tracks) {
		for (const clip of track.clips) {
			if (clip.audio) clip.audio = { ...clip.audio, id: ids.get(clip.audio.id) ?? clip.audio.id };
			if (clip.takes) clip.takes = clip.takes.map(take => ({ ...take, id: ids.get(take.id) ?? take.id }));
		}
		if (track.sample)
			track.sample = { ...track.sample, audioId: ids.get(track.sample.audioId) ?? track.sample.audioId };
		if (track.pads) {
			track.pads = Object.fromEntries(
				Object.entries(track.pads).map(([voice, pad]) => [
					voice,
					pad && { ...pad, audioId: ids.get(pad.audioId) ?? pad.audioId },
				]),
			);
		}
	}
	return song;
};

/**
 * One file holding a whole song: a short header, the song as JSON with a table of where each recording sits, then
 * the recordings' bytes as they were stored
 */
export const packSong = ({ name, song }, recordings) => {
	const table = [];
	let offset = 0;
	for (const [id, bytes] of recordings) {
		table.push({ id, offset, length: bytes.byteLength });
		offset += bytes.byteLength;
	}
	const json = new TextEncoder().encode(JSON.stringify({ name, song, recordings: table }));
	const header = new Uint8Array(12);
	header.set(new TextEncoder().encode(MAGIC));
	const view = new DataView(header.buffer);
	view.setUint32(4, VERSION, true);
	view.setUint32(8, json.byteLength, true);
	return new Blob([header, json, ...[...recordings.values()].map(bytes => new Uint8Array(bytes))], {
		type: 'application/octet-stream',
	});
};

export const unpackSong = buffer => {
	const bytes = new Uint8Array(buffer);
	if (bytes.length < 12 || new TextDecoder().decode(bytes.subarray(0, 4)) !== MAGIC)
		throw new Error("That isn't an adawable song file");
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (view.getUint32(4, true) > VERSION) throw new Error('That song file is from a newer adawable');
	const length = view.getUint32(8, true);
	const { name, song, recordings = [] } = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + length)));
	const start = 12 + length;
	const files = new Map(
		recordings.map(({ id, offset, length: size }) => [id, bytes.slice(start + offset, start + offset + size).buffer]),
	);
	if (!song?.tracks) throw new Error('That song file has no song in it');
	return { name, song, files };
};
