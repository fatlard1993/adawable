import { Notify } from '@vanilla-bean/components';

import { downloadAudio } from '../api';
import { renderSong } from '../engine/render';
import { songEnd } from '../engine/song';
import { packSong, recordingIds } from '../engine/songFile';
import { encodeWav } from '../engine/wav';

/** Hands a file to the browser to save */
export const saveFile = (blob, name) => {
	const link = document.createElement('a');
	link.href = URL.createObjectURL(blob);
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 10000);
};

/** Runs a slow export with the save button held down, so a second press can't start another */
const busy = async (studio, work) => {
	const button = studio.transport.export;
	button.options.disabled = true;
	try {
		await work();
	} finally {
		button.options.disabled = false;
	}
};

/** The whole song, mixed, as a WAV to listen to anywhere */
export const exportWav = studio =>
	busy(studio, async () => {
		if (!songEnd(studio.song)) {
			new Notify({ intent: 'warning', content: 'Add some music first, then save it as a file' });
			return;
		}
		try {
			saveFile(encodeWav(await renderSong(studio.engine, studio.song)), `${studio.record.name}.wav`);
			new Notify({ intent: 'success', content: `Saved ${studio.record.name}.wav` });
		} catch (error) {
			new Notify({ intent: 'danger', content: `Couldn't make the file: ${error.message}` });
		}
	});

/** The song with every recording it uses, as one file another adawable can open */
export const exportSongFile = studio =>
	busy(studio, async () => {
		const recordings = new Map();
		const missing = [];
		for (const id of recordingIds(studio.song)) {
			try {
				recordings.set(id, await downloadAudio(id));
			} catch {
				missing.push(id);
			}
		}
		if (missing.length) {
			new Notify({
				intent: 'warning',
				content: `${missing.length} recording${missing.length === 1 ? ' is' : 's are'} missing from this computer, so the file leaves ${missing.length === 1 ? 'it' : 'them'} out.`,
			});
		}
		saveFile(packSong({ name: studio.record.name, song: studio.song }, recordings), `${studio.record.name}.adawable`);
		new Notify({
			intent: 'success',
			content: `Saved ${studio.record.name}.adawable. Open it from the song list on any adawable.`,
		});
	});
