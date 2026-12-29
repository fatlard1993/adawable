import { Component, EmptyState, Notify, View, failureReason, styled } from '@vanilla-bean/components';

import { getSong } from '../api';
import Engine from '../engine/Engine';
import { level } from '../engine/Graph';
import History from '../engine/history';
import { barSeconds } from '../engine/music';
import { createSong, findClip, findTrack } from '../engine/song';

import Arrangement from './Arrangement';
import { exportSongFile, exportWav } from './exporting';
import Gear from './Gear';
import Guide from './Guide';
import Karaoke from './Karaoke';
import NoteEditor from './NoteEditor';
import AudioEditor from './AudioEditor';
import Transport from './Transport';
import studioScreens from './studioScreens';
import studioSounds from './studioSounds';
import studioRecording from './studioRecording';
import studioGear from './studioGear';
import studioKeyboard from './studioKeyboard';
import studioSaving from './studioSaving';
import studioEdits from './studioEdits';

const Status = styled(
	Component,
	({ colors, fontSize, space }) => `
		padding: ${space.xs} ${space.md};
		font-size: ${fontSize.xs};
		color: ${colors.muted};
		background: ${colors.surface};
		border-top: 1px solid ${colors.border};
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;

		& kbd {
			padding: 0 4px;
			border-radius: 3px;
			background: ${colors.alpha(colors.white, 0.1)};
		}
	`,
);

const CountIn = styled(
	Component,
	({ colors }) => `
		position: fixed;
		inset: 0;
		z-index: 30;
		display: none;
		align-items: center;
		justify-content: center;
		pointer-events: none;
		font-size: min(40vh, 40vw);
		font-weight: bold;
		color: ${colors.alpha(colors.white, 0.85)};
		text-shadow: 0 0 40px ${colors.alpha(colors.red, 0.8)};

		&.showing {
			display: flex;
		}
	`,
);

export default class Studio extends View {
	build() {
		this.history = new History();
		this.engine = new Engine();
		this.gear = new Gear();
		this.gear.addEventListener('midi', ({ detail }) => this.onMidi(detail));
		this.gear.initMidi().then(() => this.applyMidi());
		this.selection = {};
		this.recording = false;
		this.octave = 4;
		this.heldNotes = new Map();

		this.body = new Component({
			appendTo: this,
			style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 },
		});
		this.body.options.content = new EmptyState({ loading: true });

		this.addCleanup('studio', () => this.teardown());
		this.load();
	}

	async load() {
		const result = await getSong(this.options.id);

		if (result.status === 'error') {
			this.body.options.content = new EmptyState({
				icon: 'triangle-exclamation',
				title: "Couldn't open this song",
				message: failureReason(result),
				action: { textContent: 'Try again', onPointerPress: () => this.load() },
			});
			return;
		}

		this.record = result.body;
		this.song = this.record.song?.tracks ? { ...createSong(), tracks: [], ...this.record.song } : createSong();
		this.song.tracks.forEach(track => {
			track.armed = false;
			track.monitor = false;
		});
		this.engine.setSong(this.song);
		this.applyMidi();
		if (this.gear.settings.audioOutput) this.applyOutput();
		document.title = `${this.record.name} · adawable`;

		this.transport = new Transport({ studio: this });
		this.arrangement = new Arrangement({ studio: this, style: { flex: 1, minHeight: 0, display: 'flex' } });
		this.editor = new NoteEditor({ studio: this, style: { display: 'none' } });
		this.audioEditor = new AudioEditor({ studio: this, style: { display: 'none' } });
		this.status = new Status();
		this.countIn = new CountIn({ 'aria-live': 'assertive' });
		this.guide = new Guide({ studio: this });
		this.body.options.content = [
			this.transport,
			this.guide,
			this.arrangement,
			this.editor,
			this.audioEditor,
			this.status,
			this.countIn,
		];

		this.engine.addEventListener('play', () => {
			this.transport.sync();
			this.shareState(true);
		});
		this.engine.addEventListener('stop', event => {
			this.shareState(true);
			if (!event.detail?.restart) this.onStop();
		});
		this.engine.addEventListener('trouble', ({ detail }) =>
			this.complain(`Something in the song couldn't play: ${detail?.message || detail}`, 'danger', { anchor: false }),
		);
		this.engine.addEventListener('seek', () => this.shareState(true));

		this.wireKeyboard();
		this.wireSaving();
		this.connectScreens();
		this.frame();
		if (this.song.guide) this.guide.enter();
		else this.select({ trackId: this.song.tracks[0]?.id });
		this.pickUpKept();
		this.loadRecordings();
		this.loadSounds();
	}

	get barSeconds() {
		return barSeconds(this.song.bpm);
	}

	checkpoint() {
		this.history.record(this.song);
		this.transport?.sync();
	}

	change(apply, options) {
		this.checkpoint();
		apply(this.song);
		this.changed(options);
	}

	/**
	 * After any change: the sound follows at once; the screen catches up on the next frame, so a drag that changes
	 * things sixty times a second redraws once a frame rather than once a change. `structure` redraws the track
	 * headers and timeline now, for changes to what tracks or sections there are.
	 */
	changed({ structure = false } = {}) {
		this.engine.setSong(this.song);
		this.songChanged = true;
		if (structure) {
			this.arrangement.renderHeaders();
			this.redraw();
		} else this.redrawPending = true;
		this.save();
	}

	redraw() {
		this.redrawPending = false;
		this.arrangement.draw();
		this.refreshEditor();
		this.transport.sync();
	}

	select({ trackId = null, clipId = null }) {
		this.selection = { trackId, clipId };
		this.arrangement.renderHeaders();
		this.arrangement.draw();
		this.refreshEditor();
	}

	refreshEditor() {
		const { track, clip } = findClip(this.song, this.selection.clipId);
		const show = clip && track.kind !== 'audio';
		this.editor.elem.style.display = show ? '' : 'none';
		if (show) this.editor.show(track, clip);
		const recording = clip && track.kind === 'audio' && clip.audio;
		this.audioEditor.elem.style.display = recording ? '' : 'none';
		if (recording) this.audioEditor.show(track, clip);
		this.showHint();
	}

	/** The keyboard hint under the timeline, rebuilt only when what it says would change */
	showHint() {
		const track = findTrack(this.song, this.selection.trackId);
		const about = track ? `${track.id}:${track.kind}:${track.name}:${this.octave}:${this.song.scale}` : '';
		if (about === this.hintAbout) return;
		this.hintAbout = about;
		this.status.options.content = this.hint();
	}

	hint() {
		const track = findTrack(this.song, this.selection.trackId);
		const keys = (...list) =>
			list.flatMap((key, index) => [index ? ' ' : '', new Component({ tag: 'kbd', textContent: key })]);
		if (!track) return 'Pick a track to play it with your keyboard';
		if (track.kind === 'audio')
			return [
				`Arm ${track.name} with its record dot, pick its input, then press `,
				...keys('R'),
				' to record. Arm several tracks to record them all at once.',
			];
		const parts = [`Play ${track.name}: `, ...keys(...'ASDFGHJK')];
		if (track.kind !== 'drums') {
			parts.push(
				this.song.scale === 'chromatic' ? ', sharps on ' : ' and ',
				...keys(...(this.song.scale === 'chromatic' ? 'WETYUOP' : 'QWERTY')),
			);
			parts.push(' · ', ...keys('Z', 'X'), ` octave (${this.octave})`);
		}
		parts.push(' · ', ...keys('Space'), ' play · ', ...keys('Ctrl', 'R'), ' record · ', ...keys('Ctrl', 'Z'), ' undo');
		return parts;
	}

	undo() {
		const previous = this.history.undo(this.song);
		if (previous) this.restore(previous);
	}

	redo() {
		const next = this.history.redo(this.song);
		if (next) this.restore(next);
	}

	restore(song) {
		this.song = song;
		if (!findTrack(song, this.selection.trackId))
			this.selection = { trackId: song.tracks[0]?.id ?? null, clipId: null };
		if (!findClip(song, this.selection.clipId).clip) this.selection.clipId = null;
		this.changed({ structure: true });
	}

	teardown() {
		cancelAnimationFrame(this.animation);
		if (this.saveTimer) this.flush();
		this.engine.stop();
		this.engine.setInput(null);
		this.engine.close();
		this.gear.destroy();
		this.karaoke?.destroy();
		this.screens?.close();
	}

	frame() {
		this.animation = requestAnimationFrame(() => this.frame());
		if (this.redrawPending) this.redraw();
		const step = this.engine.currentStep();
		this.arrangement.setPlayhead(step);
		this.editor.setPlayhead(step);
		this.audioEditor.setPlayhead(step);
		this.transport.showPosition(step);
		this.showCountIn(this.engine.countInBeat());
		this.karaoke?.update(step);
		this.guide.sync();
		this.shareState();
		if (this.songChanged && performance.now() - (this.screens?.sharedAt || 0) > 50) {
			this.songChanged = false;
			this.shareSong();
		}
		if (this.engine.playing) this.arrangement.follow(step);
		const levels = new Map();
		const live = this.engine.playing || this.engine.held.size || this.engine.input;
		if (this.engine.graph && live)
			for (const [id, strip] of this.engine.graph.strips) levels.set(id, level(strip.analyser));
		this.arrangement.meters(levels);
	}

	showCountIn(beat) {
		if (beat === this.shownBeat) return;
		this.shownBeat = beat;
		this.countIn.elem.classList.toggle('showing', beat !== null);
		this.countIn.elem.textContent = beat ?? '';
	}

	openKaraoke() {
		if (this.karaoke) return;
		this.engine.stop();
		this.engine.ignoreLoop = true;
		this.karaoke = new Karaoke({ studio: this, appendTo: this.body });
	}

	closeKaraoke() {
		const { karaoke } = this;
		if (!karaoke) return;
		this.karaoke = null;
		this.engine.stop();
		this.engine.ignoreLoop = false;
		karaoke.destroy();
	}

	togglePlay() {
		if (this.engine.playing) this.engine.stop();
		else this.engine.play();
	}

	complain(content, intent = 'danger', options) {
		new Notify({ intent, content, ...options });
	}

	exportSongFile() {
		return exportSongFile(this);
	}

	exportWav() {
		return exportWav(this);
	}
}

Object.assign(
	Studio.prototype,
	studioScreens,
	studioSounds,
	studioRecording,
	studioGear,
	studioKeyboard,
	studioSaving,
	studioEdits,
);
