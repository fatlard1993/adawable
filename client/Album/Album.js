import {
	Button,
	Card,
	Component,
	Content,
	Dialog,
	Elem,
	EmptyState,
	FormDialog,
	Link,
	Notify,
	SectionLabel,
	Toolbar,
	View,
	failureReason,
	styled,
} from '@vanilla-bean/components';

import { deleteAlbum, getAlbum, getSongs, updateAlbum } from '../api';
import coverEditor from '../Cover/CoverEditor';
import { renderCover } from '../Cover/render';
import { STEPS_PER_BAR } from '../engine/music';
import { songEnd } from '../engine/song';
import ScreenLink, { soundReady } from '../live/ScreenLink';
import { showOnScreen } from '../live/phone';
import { isArcade } from '../arcadeMode';
import { paths } from '../paths';

import AlbumPlayer from './AlbumPlayer';

/** A list with one entry moved one place up (-1) or down (1) */
export const moved = (list, index, direction) => {
	const target = index + direction;
	if (target < 0 || target >= list.length) return list;
	const copy = [...list];
	[copy[index], copy[target]] = [copy[target], copy[index]];
	return copy;
};

const Layout = styled(
	Component,
	({ colors, fontSize, space }) => `
		display: grid;
		grid-template-columns: minmax(180px, 280px) 1fr;
		gap: ${space.xl};
		padding-block: ${space.lg};
		align-items: start;

		@media (max-width: 700px) {
			grid-template-columns: 1fr;
		}

		& canvas {
			width: 100%;
			aspect-ratio: 1;
			border-radius: 12px;
			box-shadow: 0 8px 30px rgb(0 0 0 / 0.5);
		}

		& .no-cover {
			aspect-ratio: 1;
			border-radius: 12px;
			display: flex;
			align-items: center;
			justify-content: center;
			font-size: 4em;
			background: ${colors.alpha(colors.white, 0.06)};
		}

		& .tracks {
			display: flex;
			flex-direction: column;
			gap: ${space.sm};
		}

		& .track {
			display: flex;
			align-items: center;
			gap: ${space.sm};
		}

		& .track .number {
			width: 1.6em;
			color: ${colors.muted};
			font-size: ${fontSize.sm};
		}

		& .track .name {
			flex: 1;
			font-weight: bold;
		}

		& .now {
			font-size: ${fontSize.sm};
			color: ${colors.green};
		}
	`,
);

export default class Album extends View {
	build() {
		this.player = new AlbumPlayer();
		this.player.addEventListener('change', () => {
			this.refresh();
			this.shareSong();
		});
		this.player.addEventListener('loaded', () => this.shareSong());
		this.player.engine.addEventListener('play', () => this.shareState(true));
		this.player.engine.addEventListener('stop', () => this.shareState(true));

		this.screens = new ScreenLink(`album-${this.options.id}`, {
			song: () => {
				const record = this.player.song;
				const song = record?.song;
				return {
					title: [this.album?.name, record?.name].filter(Boolean).join(' · '),
					lyrics: song?.lyrics || [],
					bpm: song?.bpm || 100,
					endStep: song ? songEnd(song) * STEPS_PER_BAR : 0,
					cover: song?.cover || this.album?.cover || null,
				};
			},
			state: () => {
				const { engine } = this.player;
				return {
					playing: engine.playing,
					step: engine.currentStep(),
					bpm: engine.song?.bpm || 100,
					countInBeat: null,
					album: true,
					albumPlaying: this.player.playing,
				};
			},
			onMessage: message => message?.type === 'command' && this.remote(message.action),
		});
		const share = () => {
			this.animation = requestAnimationFrame(share);
			this.shareState();
		};
		share();

		this.addCleanup('player', () => {
			cancelAnimationFrame(this.animation);
			this.screens.close();
			this.player.destroy();
		});

		this.bar = new Toolbar({
			variant: 'bar',
			heading: 'Album',
			appendTo: this,
			append: [
				new Link({
					icon: 'arrow-left',
					addClass: 'start',
					variant: 'flat',
					href: `#${paths.songs}`,
					'aria-label': 'All songs',
					tooltip: false,
				}),
			],
		});
		this.content = new Content({ column: true, appendTo: this, content: new EmptyState({ loading: true }) });
		this.load();
	}

	get tracks() {
		return (this.album?.songIds || []).filter(id => this.songs?.has(id));
	}

	shareSong() {
		this.screens?.shareSong();
	}

	shareState(now = false) {
		this.screens?.shareState(now);
	}

	/** A press on a phone or tablet */
	async remote(action) {
		const { player } = this;
		if (action === 'stop') return player.stop();
		if (!(await soundReady(player.engine, this.screens))) return;
		if (action === 'play' && !player.playing) player.play(this.tracks);
		if (action === 'next' && player.playing) player.next();
		if (action === 'previous' && player.playing) player.previous();
	}

	async load() {
		const [album, songs] = await Promise.all([getAlbum(this.options.id), getSongs()]);
		const failed = [album, songs].find(result => result.status === 'error');
		if (failed) {
			this.content.options.content = new EmptyState({
				icon: 'triangle-exclamation',
				title: failed === album ? "Couldn't open this album" : "Couldn't load the album's songs",
				message: failureReason(failed),
				action: { textContent: 'Try again', onPointerPress: () => this.load() },
			});
			return;
		}
		this.album = album.body;
		this.songs = new Map(songs.body.map(song => [song.id, song]));
		this.refresh();
	}

	async save(changes) {
		Object.assign(this.album, changes);
		this.refresh();
		const result = await updateAlbum(this.album.id, { body: { ...changes, updated: Date.now() } });
		if (result.status === 'error')
			new Notify({ intent: 'danger', content: `Couldn't save the album: ${failureReason(result)}` });
		return result;
	}

	/** A dialog's save: the album changes once the studio has it, and a failure shows in the dialog that asked */
	async saveFromDialog(changes) {
		const result = await updateAlbum(this.album.id, { body: { ...changes, updated: Date.now() } });
		if (result.status === 'success') {
			Object.assign(this.album, changes);
			this.refresh();
		}
		return result;
	}

	refresh() {
		if (!this.album) return;
		const { album, player } = this;
		document.title = `${album.name} · adawable`;
		this.bar.options.heading = album.name;
		this.bar.empty();
		const tracks = album.songIds.filter(id => this.songs.has(id));
		this.bar.append([
			new Link({
				icon: 'arrow-left',
				addClass: 'start',
				variant: 'flat',
				href: `#${paths.songs}`,
				'aria-label': 'All songs',
				tooltip: false,
			}),
			player.playing
				? new Button({ icon: 'stop', textContent: 'Stop', onPointerPress: () => player.stop() })
				: new Button({
						icon: 'play',
						textContent: 'Play album',
						disabled: !tracks.length,
						onPointerPress: () => player.play(tracks),
					}),
			new Button({
				icon: 'palette',
				variant: 'flat',
				tooltip: 'Draw the album cover',
				onPointerPress: () => this.drawCover(),
			}),
			new Button({
				icon: 'mobile-screen',
				variant: 'flat',
				tooltip: 'Open on a phone or tablet',
				onPointerPress: () => showOnScreen(paths.albumKaraoke(album.id), { sing: false }),
			}),
			...(isArcade()
				? []
				: [
						new Button({ icon: 'pen', variant: 'flat', tooltip: 'Rename', onPointerPress: () => this.rename() }),
						new Button({
							icon: 'trash',
							variant: 'flat',
							tooltip: 'Delete the album',
							onPointerPress: () => this.remove(),
						}),
					]),
		]);

		const art = album.cover
			? new Elem({ tag: 'canvas', role: 'img', 'aria-label': `${album.name} cover` })
			: new Component({ addClass: 'no-cover', textContent: '💿' });
		if (album.cover) renderCover(art.elem, album.cover, 280);

		const playingId = player.playing ? player.songIds[player.index] : null;
		const rows = tracks.map((id, index) => {
			const song = this.songs.get(id);
			return new Card(
				{ addClass: 'track' },
				new Component({ addClass: 'number', textContent: String(index + 1) }),
				new Component({
					addClass: 'name',
					append: [song.name, playingId === id ? new Component({ addClass: 'now', textContent: 'Playing now' }) : null],
				}),
				new Button({
					icon: 'play',
					variant: 'flat',
					tooltip: `Play from ${song.name}`,
					onPointerPress: () => player.play(tracks, index),
				}),
				new Button({
					icon: 'arrow-up',
					variant: 'flat',
					tooltip: 'Move up',
					disabled: index === 0,
					onPointerPress: () => this.save({ songIds: moved(tracks, index, -1) }),
				}),
				new Button({
					icon: 'arrow-down',
					variant: 'flat',
					tooltip: 'Move down',
					disabled: index === tracks.length - 1,
					onPointerPress: () => this.save({ songIds: moved(tracks, index, 1) }),
				}),
				new Button({
					icon: 'xmark',
					variant: 'flat',
					tooltip: 'Take it off the album',
					onPointerPress: () => this.save({ songIds: tracks.filter(each => each !== id) }),
				}),
			);
		});

		this.content.options.content = new Layout({
			append: [
				art,
				new Component({
					append: [
						new SectionLabel({ textContent: `${tracks.length} song${tracks.length === 1 ? '' : 's'}` }),
						new Component({
							addClass: 'tracks',
							append: [
								...(rows.length
									? rows
									: [
											new EmptyState({
												icon: 'compact-disc',
												title: 'No songs on it yet',
												message: 'Add the songs that belong on this album.',
											}),
										]),
								new Button({
									icon: 'plus',
									textContent: 'Add songs',
									variant: 'flat',
									onPointerPress: () => this.addSongs(),
								}),
							],
						}),
					],
				}),
			],
		});
	}

	addSongs() {
		const chips = [...this.songs.values()].map(
			song =>
				new Button({
					variant: 'chip',
					textContent: song.name,
					pressed: this.album.songIds.includes(song.id),
					onPointerPress: () => {
						const on = this.album.songIds.includes(song.id);
						this.save({
							songIds: on ? this.album.songIds.filter(id => id !== song.id) : [...this.album.songIds, song.id],
						});
						chip(song.id).options.pressed = !on;
					},
				}),
		);
		const chip = id => chips[[...this.songs.keys()].indexOf(id)];
		new Dialog({
			header: `Songs on ${this.album.name}`,
			size: 'fit',
			body: new Component({
				style: { display: 'flex', flexWrap: 'wrap', gap: '6px' },
				append: chips.length ? chips : 'Make some songs first!',
			}),
			buttons: ['Done'],
			onButtonPress: ({ closeDialog }) => closeDialog(),
		});
	}

	drawCover() {
		coverEditor({
			cover: this.album.cover,
			title: `A cover for ${this.album.name}`,
			onSave: cover => this.saveFromDialog({ cover }),
		});
	}

	rename() {
		new FormDialog({
			header: 'Rename album',
			inputs: [{ key: 'name', label: 'Album name', validate: name => (name.trim() ? null : 'Give it a name') }],
			data: { name: this.album.name },
			onSave: ({ name }) => this.saveFromDialog({ name: name.trim() }),
		});
	}

	async remove() {
		const confirmed = await Dialog.confirm({
			header: `Delete the album "${this.album.name}"?`,
			body: 'The songs stay; only the album goes.',
			confirmLabel: 'Delete',
			intent: 'danger',
		});
		if (!confirmed) return;
		const result = await deleteAlbum(this.album.id);
		if (result.status === 'error')
			new Notify({ intent: 'danger', content: `Couldn't delete it: ${failureReason(result)}` });
		else window.location.hash = `#${paths.songs}`;
	}
}
