import { SCALES, STEPS_PER_BAR } from './music';

/** A small seeded random source, so a roll can be repeated in tests */
export const seeded = seed => () => {
	seed |= 0;
	seed = (seed + 0x6d2b79f5) | 0;
	let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
	return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
};

const pick = (list, random) => list[Math.floor(random() * list.length)];

const note = (step, pitch, length = 1, velocity = 0.85) => ({ step, pitch, length, velocity });

/** A drum groove: kick on the one, snare on two and four, hats driving, and a fill to end on */
export const rollDrums = (bars, random = Math.random) => {
	const notes = [];
	const hatEvery = pick([2, 2, 4, 1], random);
	const kickChance = 0.15 + random() * 0.25;
	for (let bar = 0; bar < bars; bar++) {
		const base = bar * STEPS_PER_BAR;
		const fill = bar === bars - 1 && random() < 0.6;
		for (let step = 0; step < STEPS_PER_BAR; step++) {
			const at = base + step;
			if (fill && step >= 12) {
				notes.push(note(at, pick([1, 5, 6, 2], random), 1, 0.7 + random() * 0.3));
				continue;
			}
			if (step === 0 || (step === 8 && random() < 0.8) || (step % 2 === 0 && step % 4 && random() < kickChance))
				notes.push(note(at, 0, 1, 0.95));
			if (step === 4 || step === 12) notes.push(note(at, random() < 0.25 ? 2 : 1, 1, 0.9));
			if (step % hatEvery === 0) notes.push(note(at, random() < 0.08 ? 4 : 3, 1, step % 4 ? 0.55 : 0.75));
			if (step === 14 && random() < 0.15) notes.push(note(at, 7, 1, 0.6));
		}
	}
	return notes;
};

const ROLES = { bass: 'bass', wobble: 'bass', pad: 'chords', organ: 'chords' };

export const roleOf = instrument => ROLES[instrument] || 'melody';

export const ROLE_FOR_PART = { bass: 'bass', chords: 'chords', melody: 'melody' };

/** What a track plays: its part in a guided song, or else what its instrument is best at */
export const roleOfTrack = track => ROLE_FOR_PART[track.part] || roleOf(track.instrument);

const scaleNotes = (key, scale, low, high) => {
	const pitches = [];
	for (let pitch = low; pitch <= high; pitch++)
		if (SCALES[scale].steps.includes((((pitch - key) % 12) + 12) % 12)) pitches.push(pitch);
	return pitches;
};

/** A part for a synth: a bass line, chords, or a melody, always in the song's key and scale */
export const rollMelody = ({ bars, key = 0, scale = 'major', role = 'melody', random = Math.random }) => {
	const steps = bars * STEPS_PER_BAR;
	const notes = [];

	if (role === 'chords') {
		const pitches = scaleNotes(key, scale, 55, 79);
		const roots = scaleNotes(key, scale, 55, 67);
		const length = pick([8, 16, 16], random);
		for (let step = 0; step < steps; step += length) {
			const root = roots.indexOf(pick(roots, random));
			const chord = [0, 2, 4].map(offset => pitches[pitches.indexOf(roots[root]) + offset]).filter(Boolean);
			chord.forEach(pitch => notes.push(note(step, pitch, Math.min(length, steps - step), 0.7)));
		}
		return notes;
	}

	if (role === 'bass') {
		const roots = scaleNotes(key, scale, 40, 52);
		const pattern = pick(
			[
				[0, 8],
				[0, 6, 8, 14],
				[0, 3, 8, 11],
				[0, 4, 8, 12],
				[0, 10],
			],
			random,
		);
		let root = roots.find(pitch => pitch % 12 === key % 12) ?? roots[0];
		for (let bar = 0; bar < bars; bar++) {
			if (bar && random() < 0.6) root = pick(roots, random);
			const fifth = roots.find(pitch => pitch - root === 7) ?? root;
			pattern.forEach((offset, index) => {
				const pitch = index % 2 && random() < 0.4 ? fifth : root;
				const next = pattern[index + 1] ?? STEPS_PER_BAR;
				notes.push(note(bar * STEPS_PER_BAR + offset, pitch, Math.max(1, Math.min(next - offset, 4)), 0.9));
			});
		}
		return notes;
	}

	const pitches = scaleNotes(key, scale, 60, 79);
	let index = pitches.findIndex(pitch => pitch % 12 === key % 12);
	if (index < 0) index = Math.floor(pitches.length / 3);
	let step = 0;
	while (step < steps) {
		const length = pick([2, 2, 4, 4, 1, 8], random);
		if (random() < 0.82) notes.push(note(step, pitches[index], Math.min(length, steps - step), 0.75 + random() * 0.2));
		index = Math.max(0, Math.min(pitches.length - 1, index + pick([-2, -1, -1, 0, 1, 1, 2, 3, -3], random)));
		step += length;
	}
	return notes;
};

const SONG_SHAPE = [
	{ name: 'intro', bars: 2, parts: ['drums', 'chords'] },
	{ name: 'verse', bars: 4, parts: ['drums', 'bass', 'chords', 'melody'] },
	{ name: 'chorus', bars: 4, parts: ['drums', 'bass', 'chords', 'melody'] },
	{ name: 'verse', bars: 4, parts: ['drums', 'bass', 'chords', 'melody'] },
	{ name: 'chorus', bars: 4, parts: ['drums', 'bass', 'chords', 'melody'] },
	{ name: 'outro', bars: 2, parts: ['chords'] },
];

const SONG_TRACKS = [
	{ part: 'drums', kind: 'drums', name: 'Drums', instruments: ['punchy', 'tiny', 'boom'] },
	{ part: 'bass', kind: 'synth', name: 'Bass', instruments: ['bass', 'wobble'] },
	{ part: 'chords', kind: 'synth', name: 'Chords', instruments: ['pad', 'organ', 'keys'] },
	{ part: 'melody', kind: 'synth', name: 'Melody', instruments: ['lead', 'pluck', 'bell', 'chip'] },
];

/**
 * A whole song sketch: a part rolled for each kind of section, the same part again wherever that section comes back,
 * so a chorus sounds like the chorus every time
 */
export const rollSong = ({ key = 0, scale = 'major', random = Math.random, createTrack, createClip }) => {
	const parts = new Map();
	const partFor = (part, section, bars) => {
		const id = `${part}:${section}`;
		if (!parts.has(id)) {
			const role = ROLE_FOR_PART[part];
			const chords = part === 'chords' && section === 'intro';
			parts.set(
				id,
				part === 'drums'
					? rollDrums(bars, random)
					: rollMelody({ bars, key, scale, role: chords ? 'chords' : role, random }),
			);
		}
		return parts.get(id);
	};

	const tracks = SONG_TRACKS.map(({ kind, name, instruments }) =>
		createTrack({ kind, name, instrument: pick(instruments, random) }),
	);
	let start = 0;
	const sections = [];
	for (const section of SONG_SHAPE) {
		sections.push({ start, name: section.name[0].toUpperCase() + section.name.slice(1) });
		SONG_TRACKS.forEach(({ part }, index) => {
			if (!section.parts.includes(part)) return;
			tracks[index].clips.push(
				createClip({ start, length: section.bars, notes: structuredClone(partFor(part, section.name, section.bars)) }),
			);
		});
		start += section.bars;
	}

	return { bpm: 85 + Math.round(random() * 8) * 5, tracks, bars: start, sections };
};
