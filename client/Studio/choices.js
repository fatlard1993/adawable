import { DRUM_KITS, SYNTHS } from '../engine/instruments';

/** What a track can be set to play, for every list of instruments and inputs in the studio */
export const instrumentOptions = (kind, sounds = []) => [
	...Object.entries(kind === 'drums' ? DRUM_KITS : SYNTHS).map(([value, { label }]) => ({ value, label })),
	{ value: 'midi', label: 'MIDI out (Circuit)' },
	...(kind !== 'drums' && sounds.length
		? [
				{
					label: 'Sounds',
					options: sounds.map(sound => ({ value: `sound:${sound.audioId}`, label: `🐾 ${sound.name}` })),
				},
			]
		: []),
];

export const instrumentValue = track =>
	track.instrument === 'sound' ? `sound:${track.sample?.audioId}` : track.instrument;

/** Picks an instrument from the list: a built-in sound, MIDI out, or a field recording */
export const chooseInstrument = (studio, track, value) => {
	if (value.startsWith('sound:')) return studio.useSound(track, value.slice(6));
	studio.change(() => (track.instrument = value));
	studio.engine.preview(track.id, track.kind === 'drums' ? 0 : 60);
};

export const inputOptions = channels => {
	const options = [];
	for (let channel = 0; channel < channels; channel++)
		options.push({ value: `${channel}`, label: `In ${channel + 1}` });
	for (let channel = 0; channel + 1 < channels; channel += 2)
		options.push({ value: `${channel}s`, label: `In ${channel + 1}+${channel + 2}` });
	return options;
};

export const inputValue = input => `${input?.channel ?? 0}${input?.stereo ? 's' : ''}`;
