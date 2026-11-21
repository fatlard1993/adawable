import { seeded } from '../client/engine/dice';
import { TRACK_COLORS, applyRolledSong, createSong } from '../client/engine/song';

const LYRICS = [
	[2, 'Thump thump goes the dinosaur'],
	[4, 'Shaking every kitchen door'],
	[6, 'Dino stomp, dino stomp'],
	[8, 'Everybody do the dino stomp'],
	[10, 'Tiny arms but a giant roar'],
	[12, 'Dancing right across the floor'],
	[14, 'Dino stomp, dino stomp'],
	[16, 'Everybody do the dino stomp'],
	[18, 'Roar!'],
];

// Drums, bass, chords, melody
const PART_COLORS = [1, 2, 7, 5];

const circle = (cx, cy, radius, steps = 40) =>
	Array.from({ length: steps + 1 }, (_, index) => {
		const angle = (index / steps) * Math.PI * 2;
		return { x: Math.round(cx + Math.cos(angle) * radius), y: Math.round(cy + Math.sin(angle) * radius) };
	});

const hills = Array.from({ length: 33 }, (_, index) => ({
	x: index * 10,
	y: Math.round(250 + Math.sin(index / 3) * 18),
}));

/** A finished-looking song to try the studio with: rolled parts, named sections, timed lyrics and a cover */
export const demoSong = () => {
	const song = applyRolledSong({ ...createSong(), key: 0, scale: 'pentatonic' }, seeded(2026));
	song.bpm = 112;
	PART_COLORS.forEach((color, index) => song.tracks[index] && (song.tracks[index].color = TRACK_COLORS[color]));
	song.lyrics = LYRICS.map(([bar, text]) => ({ text, step: bar * 16 }));
	song.cover = {
		background: '#22233a',
		lines: [
			{ color: '#f5d547', width: 14, line: circle(240, 80, 34) },
			{ color: '#7bd96a', width: 28, line: hills },
		],
		stickers: [
			{ emoji: '🦖', x: 120, y: 210, size: 120 },
			{ emoji: '⭐', x: 60, y: 60, size: 40 },
			{ emoji: '🎸', x: 250, y: 205, size: 64 },
		],
	};
	return { name: 'Dino Stomp', song, updated: Date.now() };
};
