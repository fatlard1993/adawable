/**
 * Snaps notes onto a grid of `grid` steps (2 for eighths, 4 for beats), keeping them inside the clip. Two notes
 * of the same pitch that land on one spot become one, keeping the louder.
 */
export const quantizeNotes = (notes, grid, steps) => {
	const landed = new Map();
	for (const note of notes) {
		const step = Math.min(Math.round(note.step / grid) * grid, Math.floor((steps - 1) / grid) * grid);
		const length = Math.max(1, Math.min(note.length, steps - step));
		const key = `${step}:${note.pitch}`;
		const other = landed.get(key);
		if (!other || (note.velocity ?? 0) > (other.velocity ?? 0)) landed.set(key, { ...note, step, length });
	}
	return [...landed.values()].sort((a, b) => a.step - b.step || a.pitch - b.pitch);
};
