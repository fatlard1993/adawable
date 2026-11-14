export const COVER_SIZE = 320;

export const BACKGROUNDS = ['#fff6e0', '#ffd6e7', '#d6ecff', '#d9f7d6', '#e9ddff', '#22233a', '#ff8a5b', '#1b1b1b'];
export const INKS = ['#1b1b1b', '#e8566c', '#f2a03d', '#f5d547', '#7bd96a', '#4fc7c9', '#5b8def', '#a779e9', '#ffffff'];
export const STICKERS = ['🦖', '🚀', '⭐', '🎸', '🌈', '🐱', '🍕', '🎤', '❤️', '👾', '🦄', '🔥'];

export const emptyCover = () => ({ background: BACKGROUNDS[0], lines: [], stickers: [] });

/** Draws a cover onto a canvas at any size: background, strokes, then stickers on top */
export const renderCover = (canvas, cover, size) => {
	const ratio = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
	canvas.width = Math.round(size * ratio);
	canvas.height = Math.round(size * ratio);
	const context = canvas.getContext('2d');
	if (!context) return canvas;
	const scale = (size * ratio) / COVER_SIZE;
	context.setTransform(scale, 0, 0, scale, 0, 0);
	context.fillStyle = cover.background || BACKGROUNDS[0];
	context.fillRect(0, 0, COVER_SIZE, COVER_SIZE);
	context.lineCap = 'round';
	context.lineJoin = 'round';
	for (const { color, width, line } of cover.lines || []) {
		if (!line?.length) continue;
		context.strokeStyle = color;
		context.lineWidth = width;
		context.beginPath();
		context.moveTo(line[0].x, line[0].y);
		for (const point of line.slice(1)) context.lineTo(point.x, point.y);
		if (line.length === 1) context.lineTo(line[0].x + 0.01, line[0].y);
		context.stroke();
	}
	context.textAlign = 'center';
	context.textBaseline = 'middle';
	for (const { emoji, x, y, size: stickerSize } of cover.stickers || []) {
		context.font = `${stickerSize}px sans-serif`;
		context.fillText(emoji, x, y);
	}
	return canvas;
};
