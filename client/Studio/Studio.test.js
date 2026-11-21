import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { FakeAudioContext } from '../testing/fakeAudio';
import { silentCanvas, waitFor } from '../testing/helpers';
import { guidedSong } from '../engine/guide';
import { createClip, createSong, findClip } from '../engine/song';

import { arrangeSection, loopSection, removeSection } from './sections';
import Studio from './Studio';
import trackSettings from './TrackSettings';
import tunerDialog from './TunerDialog';

let record;
let saved;

beforeEach(() => {
	silentCanvas();
	global.AudioContext = FakeAudioContext;
	record = { id: 'song1', name: 'Dino Stomp', song: createSong() };
	saved = [];
	global.fetch = async (url, options = {}) => {
		const path = String(url);
		if (options.method === 'PATCH') saved.push(JSON.parse(options.body));
		const body = path.endsWith('/api/songs/song1') ? record : {};
		return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
	};
});

afterEach(() => {
	document.body.innerHTML = '';
});

const open = async () => {
	const studio = new Studio({ id: 'song1', appendTo: document.body });
	await waitFor(() => studio.arrangement);
	return studio;
};

const press = (key, extra = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...extra }));

describe('Studio', () => {
	test('opens a song with a header per track', async () => {
		const studio = await open();
		expect(studio.arrangement).toBeDefined();
		expect(document.querySelectorAll('.TrackHeader').length).toBe(3);
		expect(document.body.textContent).toContain('Dino Stomp');
		studio.destroy();
	});

	test('selecting a clip opens the editor; deleting it is undoable', async () => {
		const studio = await open();
		const drums = studio.song.tracks[0];
		studio.select({ trackId: drums.id, clipId: drums.clips[0].id });
		expect(studio.editor.elem.style.display).toBe('');

		press('Delete');
		expect(studio.song.tracks[0].clips.length).toBe(0);
		expect(studio.editor.elem.style.display).toBe('none');

		press('z', { ctrlKey: true });
		expect(studio.song.tracks[0].clips.length).toBe(1);

		press('z', { ctrlKey: true, shiftKey: true });
		expect(studio.song.tracks[0].clips.length).toBe(0);
		studio.destroy();
	});

	test('tapping an empty lane makes a clip there', async () => {
		const studio = await open();
		const canvas = studio.arrangement.canvas.elem;
		canvas.setPointerCapture = () => {};
		canvas.dispatchEvent(
			new PointerEvent('pointerdown', { clientX: 104 * 2 + 10, clientY: 76 * 2 + 10, button: 0, bubbles: true }),
		);
		canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
		const keys = studio.song.tracks[2];
		expect(keys.clips).toHaveLength(1);
		expect(keys.clips[0].start).toBe(2);
		expect(studio.selection.clipId).toBe(keys.clips[0].id);
		studio.destroy();
	});

	test('tapping the editor adds a note and tapping it again takes it away', async () => {
		const studio = await open();
		const drums = studio.song.tracks[0];
		const clip = drums.clips[0];
		studio.select({ trackId: drums.id, clipId: clip.id });
		const before = clip.notes.length;
		const canvas = studio.editor.canvas.elem;
		canvas.setPointerCapture = () => {};
		const tap = () => {
			canvas.dispatchEvent(
				new PointerEvent('pointerdown', { clientX: 34 * 1 + 5, clientY: 34 * 5 + 5, button: 0, bubbles: true }),
			);
			canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
		};
		tap();
		const current = studio.song.tracks[0].clips[0];
		expect(current.notes.length).toBe(before + 1);
		expect(current.notes.at(-1)).toMatchObject({ step: 1, pitch: 5 });
		tap();
		expect(studio.song.tracks[0].clips[0].notes.length).toBe(before);
		studio.destroy();
	});

	test('changes are saved', async () => {
		const studio = await open();
		studio.change(song => (song.bpm = 120));
		await studio.flush();
		expect(saved.at(-1).song.bpm).toBe(120);
		studio.destroy();
	});

	test('adding a track adds its header', async () => {
		const studio = await open();
		studio.arrangement.addTrack('audio');
		expect(studio.song.tracks.at(-1).kind).toBe('audio');
		expect(document.querySelectorAll('.TrackHeader').length).toBe(4);
		studio.destroy();
	});

	test('MIDI pads play the selected track and record while recording', async () => {
		const studio = await open();
		const drums = studio.song.tracks[0];
		studio.select({ trackId: drums.id });
		const midi = detail => studio.gear.dispatchEvent(new CustomEvent('midi', { detail }));

		midi({ type: 'noteon', channel: 10, note: 62, velocity: 1 });
		expect(studio.heldNotes.has('midi:10:62')).toBe(true);
		midi({ type: 'noteoff', channel: 10, note: 62 });
		expect(studio.heldNotes.size).toBe(0);

		studio.recording = true;
		studio.engine.playing = true;
		studio.engine.currentStep = () => 16 * 5 + 3;
		midi({ type: 'noteon', channel: 10, note: 62, velocity: 0.5 });
		const clip = drums.clips.find(({ start }) => start === 5);
		expect(clip.notes).toEqual([{ step: 3, pitch: 1, length: 1, velocity: 0.5 }]);
		studio.engine.playing = false;
		studio.recording = false;
		studio.destroy();
	});

	test('a press on a track header selects it; a touch that starts a scroll, or a press on its controls, does not', async () => {
		const studio = await open();
		const second = studio.song.tracks[1];
		const stripe = () => studio.arrangement.headerViews[1].elem.querySelector('.stripe');
		stripe().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		expect(studio.selection.trackId).not.toBe(second.id);
		studio.arrangement.headerViews[1].elem.querySelector('button').click();
		expect(studio.selection.trackId).not.toBe(second.id);
		stripe().click();
		expect(studio.selection.trackId).toBe(second.id);
		studio.destroy();
	});

	test("a track's dropdowns keep the track menu away", async () => {
		const studio = await open();
		const header = studio.arrangement.headerViews[0];
		const select = header.elem.querySelector('select');
		select.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		expect(header.menu.isOpen).toBeFalsy();
		header.elem
			.querySelector('.stripe')
			.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		expect(header.menu.isOpen).toBe(true);
		header.menu.close();
		studio.destroy();
	});

	test('re-recording over the loop clears it at the first note of each pass', async () => {
		const studio = await open();
		const drums = studio.song.tracks[0];
		studio.song.loopRecord = 'replace';
		studio.select({ trackId: drums.id });
		studio.recording = true;
		studio.engine.playing = true;
		studio.take = { mode: 'replace', clearedPass: null };
		studio.engine.currentStep = () => 5;
		studio.engine.currentPass = () => 0;
		studio.startNote('a', drums, 0, 1);
		expect(drums.clips[0].notes).toEqual([{ step: 5, pitch: 0, length: 1, velocity: 1 }]);
		studio.endNote('a');

		studio.engine.currentStep = () => 7;
		studio.startNote('s', drums, 1, 1);
		expect(drums.clips[0].notes).toHaveLength(2);
		studio.endNote('s');

		studio.engine.currentPass = () => 1;
		studio.startNote('d', drums, 2, 1);
		expect(drums.clips[0].notes.map(({ pitch }) => pitch)).toEqual([2]);
		studio.endNote('d');
		studio.engine.playing = false;
		studio.recording = false;
		studio.destroy();
	});

	test('the audio editor cuts, fades, and slides a recording', async () => {
		const studio = await open();
		const data = new Float32Array(8000 * 10).fill(0.5);
		studio.engine.buffers.set('r', { duration: 10, sampleRate: 8000, length: data.length, getChannelData: () => data });
		const clip = createClip({ start: 0, length: 1, audio: { id: 'r', trim: 1 } });
		studio.arrangement.addTrack('audio');
		const track = studio.song.tracks.at(-1);
		track.clips.push(clip);
		studio.select({ trackId: track.id, clipId: clip.id });

		const editor = studio.audioEditor;
		expect(editor.elem.style.display).toBe('');
		editor.fitClip();
		const canvas = editor.canvas.elem;
		canvas.setPointerCapture = () => {};
		const drag = (fromX, toX, y = 100) => {
			canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: fromX, clientY: y, button: 0, bubbles: true }));
			canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: toX, clientY: y, bubbles: true }));
			canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
		};
		const clipSeconds = editor.clipSeconds;

		drag(editor.toX(1 + clipSeconds), editor.toX(1 + clipSeconds - 0.5));
		expect(clip.cutOut).toBeCloseTo(clipSeconds - 0.5, 2);

		drag(editor.toX(1), editor.toX(1.25));
		expect(clip.cutIn).toBeCloseTo(0.25, 2);

		drag(editor.toX(1.25), editor.toX(1.5), 5);
		expect(clip.fadeIn).toBeCloseTo(0.25, 2);

		drag(editor.toX(1 + clipSeconds / 2), editor.toX(1 + clipSeconds / 2 + 0.5));
		expect(clip.audio.trim).toBeCloseTo(0.5, 2);

		studio.undo();
		expect(findClip(studio.song, clip.id).clip.audio.trim).toBeCloseTo(1, 5);
		studio.destroy();
	});

	test('track settings set the amp and the voice, as one undo', async () => {
		const studio = await open();
		studio.arrangement.addTrack('audio');
		const track = studio.song.tracks.at(-1);
		trackSettings(studio, track);
		await new Promise(resolve => setTimeout(resolve, 30));
		const press = label =>
			[...document.querySelectorAll('dialog button')].find(button => button.textContent.trim() === label).click();

		press('Rock');
		expect(track.fx).toMatchObject({ drive: 0.6, treble: 0.3 });
		press('Auto-tune');
		expect(track.voice).toBe('tune');

		studio.undo();
		const restored = studio.song.tracks.at(-1);
		expect(restored.fx).toBeUndefined();
		expect(restored.voice).toBeUndefined();
		studio.destroy();
	});

	test('karaoke shows the line being sung and taps in the timing', async () => {
		const studio = await open();
		studio.song.lyrics = [{ text: 'Dino stomp' }, { text: 'Roar roar roar' }];
		studio.openKaraoke();
		const karaoke = studio.karaoke;
		karaoke.update(40);
		expect(karaoke.current.elem.textContent).toBe('Roar roar roar');
		expect(karaoke.previous.elem.textContent).toBe('Dino stomp');

		studio.engine.play = async () => {};
		karaoke.toggleTiming();
		studio.engine.playing = true;
		studio.engine.currentStep = () => 17;
		press('Enter');
		expect(studio.song.lyrics[0].step).toBe(16);
		studio.engine.currentStep = () => 47;
		press('Enter');
		expect(studio.song.lyrics[1].step).toBe(48);

		studio.engine.playing = false;
		press('Escape');
		expect(studio.karaoke).toBeNull();
		studio.undo();
		expect(studio.song.lyrics[0].step).toBeUndefined();
		studio.destroy();
	});

	test("karaoke is a dialog: keys pressed on it are still the studio's, and closing it leaves karaoke", async () => {
		const studio = await open();
		studio.song.lyrics = [{ text: 'Dino stomp' }];
		studio.openKaraoke();
		const stage = studio.karaoke.stage;
		await new Promise(resolve => setTimeout(resolve, 30));
		expect(stage.elem.tagName).toBe('DIALOG');
		expect(stage.isOpen).toBe(true);

		studio.engine.play = async () => {};
		studio.karaoke.toggleTiming();
		studio.engine.playing = true;
		studio.engine.currentStep = () => 33;
		stage.elem.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(studio.song.lyrics[0].step).toBe(32);

		studio.engine.playing = false;
		stage.close();
		expect(studio.karaoke).toBeNull();
		studio.destroy();
	});

	test('the timeline zooms, and clips land where they are tapped at any zoom', async () => {
		const studio = await open();
		const { arrangement } = studio;
		arrangement.zoomBy(2);
		expect(arrangement.barWidth).toBe(208);
		const canvas = arrangement.canvas.elem;
		canvas.setPointerCapture = () => {};
		canvas.dispatchEvent(
			new PointerEvent('pointerdown', { clientX: 208 * 3 + 10, clientY: 76 * 1 + 10, button: 0, bubbles: true }),
		);
		canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
		expect(studio.song.tracks[1].clips[0].start).toBe(3);
		arrangement.zoomBy(100);
		expect(arrangement.barWidth).toBe(416);
		arrangement.zoomBy(0.001);
		expect(arrangement.barWidth).toBe(24);
		arrangement.zoomBy(104 / 24);
		studio.destroy();
	});

	test('presses from another screen drive the studio', async () => {
		const studio = await open();
		const calls = [];
		studio.engine.play = async () => calls.push('play');
		studio.engine.stop = () => calls.push('stop');
		studio.engine.seek = step => calls.push(`seek ${step}`);
		studio.toggleRecord = async () => calls.push('record');
		await studio.remote('play');
		await studio.remote('record');
		await studio.remote('stop');
		await studio.remote('start');
		expect(calls).toEqual(['play', 'record', 'stop', 'seek 0']);
		studio.destroy();
	});

	test('the dice roll new notes into the open clip, and undo brings the old ones back', async () => {
		const studio = await open();
		studio.engine.play = async () => {};
		const drums = studio.song.tracks[0];
		const before = structuredClone(drums.clips[0].notes);
		studio.select({ trackId: drums.id, clipId: drums.clips[0].id });
		studio.editor.roll();
		const rolled = studio.song.tracks[0].clips[0].notes;
		expect(rolled.some(({ step, pitch }) => step === 0 && pitch === 0)).toBe(true);
		studio.undo();
		expect(studio.song.tracks[0].clips[0].notes).toEqual(before);
		studio.destroy();
	});

	test('rolling a whole song swaps the instruments, keeps the microphones, and undoes in one', async () => {
		const studio = await open();
		studio.arrangement.addTrack('audio');
		const voice = studio.song.tracks.at(-1);
		studio.rollWholeSong();
		expect(studio.song.tracks.map(({ name }) => name)).toEqual(['Drums', 'Bass', 'Chords', 'Melody', voice.name]);
		expect(studio.song.loop.on).toBe(false);
		studio.undo();
		expect(studio.song.tracks.map(({ name }) => name)).toEqual(['Drums', 'Bass', 'Keys', voice.name]);
		studio.destroy();
	});

	test('sections loop, rename and remove, each one undo', async () => {
		const studio = await open();
		studio.engine.seek = () => {};
		studio.change(song => {
			song.sections = [
				{ id: 'v', start: 0, name: 'Verse', color: '#fff' },
				{ id: 'c', start: 2, name: 'Chorus', color: '#fff' },
			];
		});
		loopSection(studio, 'v');
		expect(studio.song.loop).toEqual({ on: true, start: 0, end: 2 });
		removeSection(studio, 'c');
		expect(studio.song.sections.map(({ id }) => id)).toEqual(['v']);
		studio.undo();
		expect(studio.song.sections).toHaveLength(2);
		studio.destroy();
	});

	test('section moves are one undo each, and a move with nowhere to go changes nothing', async () => {
		const studio = await open();
		studio.change(song => {
			song.sections = [
				{ id: 'v', start: 0, name: 'Verse', color: '#fff' },
				{ id: 'c', start: 2, name: 'Chorus', color: '#fff' },
			];
		});
		const before = JSON.stringify(studio.song);
		arrangeSection(studio, 'duplicate', 'v');
		expect(studio.song.sections).toHaveLength(3);
		studio.undo();
		expect(JSON.stringify(studio.song)).toBe(before);
		const depth = studio.history.undoStack.length;
		arrangeSection(studio, 'earlier', 'v');
		expect(studio.history.undoStack.length).toBe(depth);
		expect(JSON.stringify(studio.song)).toBe(before);
		studio.destroy();
	});

	test('arcade mode keeps tracks safe and the full studio tools out of the way', async () => {
		localStorage.setItem('adawable.arcade', 'true');
		const studio = await open();
		const count = studio.song.tracks.length;
		studio.deleteTrack(studio.song.tracks[0].id);
		expect(studio.song.tracks).toHaveLength(count);
		expect(studio.transport.gear.elem.classList.contains('full-studio')).toBe(true);
		expect(document.body.textContent).toContain('Hold to leave');
		const header = studio.arrangement.headerViews[0];
		header.elem
			.querySelector('.stripe')
			.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		expect(header.menu.isOpen).toBeFalsy();
		localStorage.removeItem('adawable.arcade');
		studio.destroy();
	});

	test('a browser left in kid mode, as arcade mode was called, is moved into arcade mode once', async () => {
		const { carryOverKidMode, isArcade } = await import('../arcadeMode');
		localStorage.setItem('adawable.kidMode', 'true');
		carryOverKidMode();
		expect(isArcade()).toBe(true);
		expect(localStorage.getItem('adawable.kidMode')).toBeNull();
		localStorage.removeItem('adawable.arcade');
		expect(isArcade()).toBe(false);
	});

	test('a guided song walks part by part, one undo a step, copying each part through the song', async () => {
		record.song = guidedSong('dance');
		const studio = await open();
		const title = () => studio.guide.elem.querySelector('.title').textContent;
		expect(studio.history.undoStack).toHaveLength(0);
		expect(saved).toHaveLength(0);
		expect(title()).toContain('The beat');
		expect(studio.song.loop).toMatchObject({ on: true, start: 2, end: 6 });
		expect(studio.editor.elem.style.display).toBe('');

		await studio.guide.playAlong();
		expect(studio.recording).toBe(true);
		expect(studio.take.startStep).toBe(32);
		studio.engine.stop();

		studio.guide.roll();
		const rolled = studio.song.tracks[0].clips[0].notes.length;
		expect(rolled).toBeGreaterThan(0);
		const depth = studio.history.undoStack.length;
		studio.guide.go(1);
		studio.guide.sync();
		expect(studio.history.undoStack).toHaveLength(depth + 1);
		expect(studio.song.tracks[0].clips.map(({ start }) => start).toSorted((a, b) => a - b)).toEqual([2, 6, 10, 14]);
		expect(title()).toContain('The bass');
		expect(studio.song.tracks[1].clips).toHaveLength(1);

		studio.undo();
		studio.guide.sync();
		expect(title()).toContain('The beat');
		expect(studio.song.tracks[0].clips).toHaveLength(1);

		studio.guide.go(1);
		studio.guide.go(2);
		studio.guide.sync();
		expect(studio.song.tracks[1].clips).toHaveLength(0);
		expect(studio.guide.elem.querySelector('.steps .skipped').textContent).toContain('The bass');

		studio.guide.go(6);
		studio.guide.sync();
		expect(title()).toContain('Your song is done');
		expect(studio.song.loop.on).toBe(false);
		studio.guide.finish();
		studio.guide.sync();
		expect(studio.song.guide).toBeUndefined();
		expect(studio.guide.elem.style.display).toBe('none');
		studio.undo();
		studio.guide.sync();
		expect(studio.guide.elem.style.display).toBe('');
		expect(title()).toContain('Your song is done');
		studio.destroy();
	});

	test("the guide marks the step it's on as the current step", async () => {
		record.song = { ...guidedSong('rock'), guide: { type: 'rock', step: 2 } };
		const studio = await open();
		const current = [...studio.guide.elem.querySelectorAll('.steps [aria-current]')];
		expect(current.map(each => [each.getAttribute('aria-current'), each.className.includes('now')])).toEqual([
			['step', true],
		]);
		expect(current[0].textContent).toContain('chords');
		studio.destroy();
	});

	test("the guide's pads play the part and are recorded while playing along", async () => {
		record.song = guidedSong('rock');
		const studio = await open();
		const pads = studio.guide.elem.querySelectorAll('.pads button');
		expect(pads).toHaveLength(8);
		expect(pads[0].textContent).toBe('Kick');
		studio.song.countIn = false;
		await studio.guide.playAlong();
		studio.engine.context.currentTime = studio.engine.startTime + 0.01;
		pads[1].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		pads[1].dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
		studio.engine.stop();
		expect(studio.song.tracks[0].clips.flatMap(clip => clip.notes).some(note => note.pitch === 1)).toBe(true);
		studio.destroy();
	});

	test("the guide makes the part's sound from words when the studio can, or from its suggestion: a kit for the beat, an instrument after", async () => {
		const serve = global.fetch;
		global.fetch = async (url, options) =>
			String(url).endsWith('/api/generate')
				? new Response(JSON.stringify({ ready: true, left: 300, budget: 300 }), {
						status: 200,
						headers: { 'content-type': 'application/json' },
					})
				: serve(url, options);
		record.song = guidedSong('rock');
		const studio = await open();
		await waitFor(() => studio.guide.elem.querySelector('.make'));
		const made = [];
		studio.makeKit = async (words, track) => Boolean(made.push(['kit', words, track.part]));
		studio.makeInstrument = async (words, track) => Boolean(made.push(['instrument', words, track.part]));
		studio.engine.play = () => {};

		await studio.guide.makeSound();
		studio.guide.makeWords.options.value = 'pots and pans';
		studio.guide.makeWords.elem.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
		await waitFor(() => made.length === 2);
		studio.guide.go(1);
		expect(studio.guide.makeWords.options.value).toBe('');
		studio.guide.makeWords.options.value = 'a tuba';
		await studio.guide.makeSound();
		expect(made).toEqual([
			['kit', 'A garage band in a tin shed', 'drums'],
			['kit', 'pots and pans', 'drums'],
			['instrument', 'a tuba', 'bass'],
		]);
		studio.destroy();
	});

	test("the guide's pads play while Space is held on them, as while a finger is", async () => {
		record.song = guidedSong('rock');
		const studio = await open();
		const pad = studio.guide.elem.querySelectorAll('.pads button')[2];
		const key = (type, repeat = false) =>
			pad.dispatchEvent(new KeyboardEvent(type, { key: ' ', repeat, bubbles: true, cancelable: true }));
		const playing = studio.engine.playing;
		key('keydown');
		expect(studio.heldNotes.has('pad:2')).toBe(true);
		key('keydown', true);
		expect(studio.engine.playing).toBe(playing);
		key('keyup');
		expect(studio.heldNotes.has('pad:2')).toBe(false);
		studio.destroy();
	});

	test('singing again in the guide replaces the take, and a broken mic adds nothing', async () => {
		record.song = { ...guidedSong('lullaby'), guide: { type: 'lullaby', step: 5 } };
		const studio = await open();
		studio.openInput = async () => {
			throw new Error('Permission denied');
		};
		const tracks = studio.song.tracks.length;
		await studio.guide.sing();
		expect(studio.song.tracks).toHaveLength(tracks);
		expect(document.body.textContent).toContain("microphone isn't working");

		studio.openInput = async () => {};
		studio.toggleRecord = async () => {};
		await studio.guide.sing();
		const singing = studio.song.tracks.at(-1);
		expect(singing.part).toBe('singing');
		studio.engine.buffers = new Map();
		const where = { start: 0, songAt: 0, latency: 0, loop: null, mode: 'stack', replace: true };
		const buffer = { duration: 4, numberOfChannels: 1, getChannelData: () => new Float32Array(400) };
		const take = id => ({ trackId: singing.id, id, buffer, startTime: 0 });
		await studio.saveTakes([take('a1')], where);
		await studio.saveTakes([take('a2')], where);
		expect(studio.song.tracks).toHaveLength(tracks + 1);
		expect(singing.clips.map(clip => clip.audio.id)).toEqual(['a2']);
		studio.destroy();
	});

	test('a save on its way holds the next one back, so one screen never conflicts with itself', async () => {
		const studio = await open();
		let answer;
		const sent = [];
		global.fetch = async (url, options = {}) => {
			if (options.method === 'PATCH') {
				sent.push(JSON.parse(options.body)._v);
				await new Promise(resolve => (answer = resolve));
				const v = sent.length + 1;
				return new Response(JSON.stringify({ ...record, _v: v }), { headers: { 'content-type': 'application/json' } });
			}
			return new Response(JSON.stringify(record), { headers: { 'content-type': 'application/json' } });
		};
		studio.record._v = 1;
		const first = studio.flush();
		await waitFor(() => sent.length === 1);
		studio.change(song => (song.bpm = 123));
		studio.flush();
		expect(sent).toHaveLength(1);
		answer();
		await first;
		await waitFor(() => sent.length === 2);
		expect(sent).toEqual([1, 2]);
		answer();
		studio.destroy();
	});

	test("a take sung on a phone lands on the singer's own track, lined up", async () => {
		const studio = await open();
		studio.engine.loadAudio = async () => ({ duration: 9 });
		await studio.addPhoneTake({ id: 'p1', singer: 'Emma', zeroOffset: -2.3, duration: 9, firstStep: 17 });
		const track = studio.song.tracks.at(-1);
		expect(track.name).toBe('🎤 Emma');
		expect(track.clips[0]).toMatchObject({ start: 1, audio: { id: 'p1' } });
		expect(track.clips[0].audio.trim).toBeCloseTo(-2.3 + studio.barSeconds, 5);
		await studio.addPhoneTake({ id: 'p2', singer: 'Emma', zeroOffset: -2.3, duration: 9, firstStep: 17 });
		expect(studio.song.tracks.filter(({ name }) => name.startsWith('🎤 Emma'))).toHaveLength(2);
		studio.destroy();
	});

	test('a field sound drops in at the playhead on its own track', async () => {
		const studio = await open();
		studio.engine.loadAudio = async () => ({ duration: 3 });
		studio.engine.currentStep = () => 16 * 2 + 5;
		await studio.addSound({ name: 'Goat', audioId: 'g1', duration: 3 });
		const track = studio.song.tracks.at(-1);
		expect(track.name).toBe('🐾 Goat');
		expect(track.clips[0]).toMatchObject({
			start: 2,
			length: Math.ceil(3 / studio.barSeconds),
			audio: { id: 'g1', trim: 0 },
		});
		expect(studio.selection.clipId).toBe(track.clips[0].id);
		studio.destroy();
	});

	test('a sound becomes an instrument, or a drum pad, in one undo each', async () => {
		const studio = await open();
		studio.sounds = [{ id: 'x', name: 'Goat', audioId: 'goat', duration: 1 }];
		studio.engine.loadAudio = async () => ({});
		studio.engine.preview = () => {};
		await studio.soundInstrument(studio.sounds[0]);
		const goat = studio.song.tracks.at(-1);
		expect(goat).toMatchObject({ name: '🐾 Goat', instrument: 'sound', sample: { audioId: 'goat', name: 'Goat' } });
		await studio.useSound(studio.song.tracks[0], 'goat', 1);
		expect(studio.song.tracks[0].pads[1]).toEqual({ audioId: 'goat', name: 'Goat' });
		await studio.useSound(studio.song.tracks[0], null, 1);
		expect(studio.song.tracks[0].pads[1]).toBeUndefined();
		studio.undo();
		expect(studio.song.tracks[0].pads[1]).toEqual({ audioId: 'goat', name: 'Goat' });
		studio.destroy();
	});

	test('sounds made from words: a kit on the drum pads and an instrument on a part, one undo each', async () => {
		const kit = Array.from({ length: 8 }, (_, voice) => ({
			id: `k${voice}`,
			name: `Robot: ${voice}`,
			audioId: `k${voice}`,
		}));
		const cello = { id: 'c', name: 'a cello', audioId: 'cello' };
		const asked = [];
		const answer = body =>
			new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
		const serve = global.fetch;
		global.fetch = async (url, options = {}) => {
			const path = String(url);
			if (path.includes('/api/generate/')) asked.push({ path, body: JSON.parse(options.body) });
			if (path.endsWith('/api/generate/kit')) return answer({ sounds: kit, cached: false });
			if (path.endsWith('/api/generate/sound')) return answer({ sound: cello, cached: false });
			if (path.endsWith('/api/sounds')) return answer([...kit, cello]);
			return serve(url, options);
		};
		const studio = await open();
		studio.engine.loadAudio = async () => ({});
		studio.engine.preview = () => {};
		const drums = studio.song.tracks[0];

		await studio.makeKit('a robot junkyard', drums);
		expect(Object.keys(studio.song.tracks[0].pads)).toHaveLength(8);
		expect(studio.song.tracks[0].pads[3]).toEqual({ audioId: 'k3', name: 'Robot: 3' });
		studio.undo();
		expect(studio.song.tracks[0].pads ?? {}).toEqual({});

		await studio.makeKit('a robot junkyard', drums);
		expect(asked.map(each => each.body.again)).toEqual([false, true]);

		const keys = studio.song.tracks[2];
		await studio.makeInstrument('a cello', keys);
		expect(studio.song.tracks[2]).toMatchObject({ instrument: 'sound', sample: { audioId: 'cello', name: 'a cello' } });
		expect(asked.at(-1).body).toMatchObject({ description: 'a cello', note: true });
		studio.destroy();
	});

	test('pads tapped on a phone play the track, and record while recording', async () => {
		const studio = await open();
		const drums = studio.song.tracks[0];
		studio.phonePad({ trackId: drums.id, pitch: 2, down: true, player: 'p' });
		expect(studio.heldNotes.has(`pad:p:${drums.id}:2`)).toBe(true);
		studio.phonePad({ trackId: drums.id, pitch: 2, down: false, player: 'p' });
		expect(studio.heldNotes.size).toBe(0);
		studio.recording = true;
		studio.engine.playing = true;
		studio.engine.currentStep = () => 16 * 6 + 2;
		studio.phonePad({ trackId: drums.id, pitch: 2, down: true, player: 'p' });
		studio.phonePad({ trackId: drums.id, pitch: 2, down: false, player: 'p' });
		expect(drums.clips.find(({ start }) => start === 6).notes[0]).toMatchObject({ step: 2, pitch: 2 });
		studio.engine.playing = false;
		studio.recording = false;
		studio.destroy();
	});

	test('tighten snaps the open clip onto the beat, as one undo', async () => {
		const studio = await open();
		const drums = studio.song.tracks[0];
		drums.clips[0].notes = [{ step: 3, pitch: 0, length: 1, velocity: 0.9 }];
		studio.select({ trackId: drums.id, clipId: drums.clips[0].id });
		studio.editor.tighten(4);
		expect(studio.song.tracks[0].clips[0].notes).toEqual([{ step: 4, pitch: 0, length: 1, velocity: 0.9 }]);
		studio.undo();
		expect(studio.song.tracks[0].clips[0].notes[0].step).toBe(3);
		studio.destroy();
	});

	test('the loudness strip paints how hard each note hits, as one undo', async () => {
		const studio = await open();
		const drums = studio.song.tracks[0];
		drums.clips[0].notes = [
			{ step: 0, pitch: 0, length: 1, velocity: 0.9 },
			{ step: 0, pitch: 3, length: 1, velocity: 0.9 },
			{ step: 1, pitch: 3, length: 1, velocity: 0.9 },
		];
		studio.select({ trackId: drums.id, clipId: drums.clips[0].id });
		const lane = studio.editor.lane.elem;
		lane.setPointerCapture = () => {};
		const width = studio.editor.stepWidth;
		lane.dispatchEvent(new PointerEvent('pointerdown', { clientX: 2, clientY: 56 * 0.75, button: 0, bubbles: true }));
		lane.dispatchEvent(new PointerEvent('pointermove', { clientX: width + 2, clientY: 56 * 0.75, bubbles: true }));
		lane.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
		expect(studio.song.tracks[0].clips[0].notes.map(({ velocity }) => velocity)).toEqual([0.25, 0.25, 0.25]);
		studio.undo();
		expect(studio.song.tracks[0].clips[0].notes.map(({ velocity }) => velocity)).toEqual([0.9, 0.9, 0.9]);
		studio.destroy();
	});

	test('clips fade in, out, and crossfade into their neighbors, each one undo', async () => {
		const studio = await open();
		const keys = studio.song.tracks[2];
		studio.change(() =>
			keys.clips.push(createClip({ start: 0, length: 1, notes: [] }), createClip({ start: 1, length: 1, notes: [] })),
		);
		const [first, second] = keys.clips;
		studio.select({ trackId: keys.id, clipId: first.id });
		studio.fadeSelected('fadeIn');
		expect(first.fadeIn).toBeCloseTo(studio.barSeconds);
		studio.fadeSelected('fadeIn');
		expect(first.fadeIn).toBe(0);
		studio.crossfadeSelected();
		expect([first.fadeOut, second.fadeIn]).toEqual([studio.barSeconds / 2, studio.barSeconds / 2]);
		studio.undo();
		const restored = studio.song.tracks[2].clips;
		expect([restored[0].fadeOut, restored[1].fadeIn]).toEqual([undefined, undefined]);
		studio.select({ trackId: keys.id, clipId: restored[1].id });
		const depth = studio.history.undoStack.length;
		studio.crossfadeSelected();
		expect(studio.history.undoStack.length).toBe(depth);
		studio.destroy();
	});

	test('the volume line adds, drags and removes points on a track', async () => {
		const studio = await open();
		const { arrangement } = studio;
		const keys = studio.song.tracks[2];
		arrangement.showLine(keys.id, 'volume');
		const canvas = arrangement.canvas.elem;
		canvas.setPointerCapture = () => {};
		const top = 76 * 2;
		canvas.dispatchEvent(
			new PointerEvent('pointerdown', { clientX: 104 * 2, clientY: top + 6, button: 0, bubbles: true }),
		);
		canvas.dispatchEvent(
			new PointerEvent('pointermove', { clientX: 104 * 3, clientY: top + 6 + (76 - 12) / 2, bubbles: true }),
		);
		canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
		expect(studio.song.tracks[2].automation.volume).toEqual([{ step: 48, value: 0.5 }]);
		canvas.dispatchEvent(
			new MouseEvent('dblclick', { clientX: 104 * 3, clientY: top + 6 + (76 - 12) / 2, bubbles: true }),
		);
		expect(studio.song.tracks[2].automation.volume).toEqual([]);
		studio.undo();
		studio.undo();
		expect(studio.song.tracks[2].automation).toBeUndefined();
		studio.destroy();
	});

	test('a pan line is drawn on its own, beside the volume line', async () => {
		const studio = await open();
		const { arrangement } = studio;
		const keys = studio.song.tracks[2];
		arrangement.showLine(keys.id, 'pan');
		const canvas = arrangement.canvas.elem;
		canvas.setPointerCapture = () => {};
		canvas.dispatchEvent(
			new PointerEvent('pointerdown', { clientX: 0, clientY: 76 * 2 + 6, button: 0, bubbles: true }),
		);
		canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
		expect(studio.song.tracks[2].automation).toEqual({ pan: [{ step: 0, value: 1 }] });
		arrangement.showLine(keys.id, null);
		expect(arrangement.automating.size).toBe(0);
		studio.destroy();
	});

	test('moving a control while recording writes it into the line, as one undo for the take', async () => {
		const studio = await open();
		const keys = studio.song.tracks[2];
		const volumeBefore = keys.volume;
		expect(studio.writeLine(keys, 'volume', 0.4)).toBe(false);

		studio.recording = true;
		studio.engine.playing = true;
		studio.engine.currentStep = () => 8;
		studio.writeLine(keys, 'volume', 0.4);
		studio.engine.currentStep = () => 12;
		studio.writeLine(keys, 'volume', 0.9);
		studio.writeLine(keys, 'pan', 0.25);
		expect(keys.automation.volume).toEqual([
			{ step: 8, value: 0.4 },
			{ step: 12, value: 0.9 },
		]);
		expect(keys.automation.pan).toEqual([{ step: 12, value: 0.25 }]);
		expect(keys.volume).toBe(volumeBefore);
		expect(studio.arrangement.automating.get(keys.id)).toBe('pan');

		studio.engine.playing = false;
		studio.recording = false;
		studio.undo();
		expect(studio.song.tracks[2].automation).toBeUndefined();
		studio.destroy();
	});

	test('the tuner names the guitar string it hears and says when it is in tune', async () => {
		const studio = await open();
		const context = studio.engine.context;
		context.sampleRate = 44100;
		studio.openInput = async () => {};
		studio.engine.input = { channels: 2, source: { disconnect() {} }, splitter: { connect() {}, disconnect() {} } };
		const make = context.createAnalyser.bind(context);
		context.createAnalyser = () => {
			const analyser = make();
			analyser.getFloatTimeDomainData = data =>
				data.forEach((_, index) => (data[index] = 0.5 * Math.sin((2 * Math.PI * 110 * index) / 44100)));
			return analyser;
		};
		await tunerDialog(studio);
		await new Promise(resolve => setTimeout(resolve, 150));
		const dialog = document.querySelector('dialog');
		expect(dialog.querySelector('.note').textContent).toBe('A2');
		expect(dialog.querySelector('.words').textContent).toBe('In tune!');
		[...dialog.querySelectorAll('button')].find(button => button.textContent.trim() === 'Close').click();
		studio.destroy();
	});

	test('a save that finds the song changed elsewhere asks before overwriting', async () => {
		const studio = await open();
		studio.record._v = 3;
		const sent = [];
		global.fetch = async (url, options = {}) => {
			if (options.method === 'PATCH') {
				sent.push(JSON.parse(options.body));
				if (sent.length === 1)
					return Response.json(
						{ error: 'Changed', _conflict: true, current: { ...record, _v: 4, song: { ...record.song, bpm: 140 } } },
						{ status: 409 },
					);
				return Response.json({ ...record, _v: 5 });
			}
			return Response.json({});
		};
		studio.change(song => (song.bpm = 90));
		await studio.flush();
		expect(sent[0]._v).toBe(3);
		expect(studio.conflict._v).toBe(4);
		await studio.flush();
		expect(sent).toHaveLength(1);
		studio.adopt(studio.conflict);
		expect(studio.song.bpm).toBe(140);
		expect(studio.record._v).toBe(4);
		studio.undo();
		expect(studio.song.bpm).toBe(90);
		studio.destroy();
	});
});
