export const paths = {
	songs: '/songs',
	field: '/field',
	song: id => `/songs/${id}`,
	album: id => `/albums/${id}`,
	albumKaraoke: id => `/albums/${id}/karaoke`,
	karaoke: id => `/songs/${id}/karaoke`,
	pads: id => `/songs/${id}/pads`,
};
