import { Router } from '@vanilla-bean/components';

import { paths } from './paths';
import Album from './Album';
import FieldRecorder from './Field';
import KaraokeView from './KaraokeView';
import PadsView from './PadsView';
import SongList from './SongList';
import Studio from './Studio';

const router = new Router({
	views: {
		[paths.songs]: SongList,
		[paths.field]: FieldRecorder,
		[paths.song(':id')]: Studio,
		[paths.karaoke(':id')]: KaraokeView,
		[paths.pads(':id')]: PadsView,
		[paths.album(':id')]: Album,
		[paths.albumKaraoke(':album')]: KaraokeView,
	},
});

export default router;
