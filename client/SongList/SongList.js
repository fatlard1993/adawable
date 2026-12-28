import {
	Button,
	Card,
	Component,
	Content,
	ContextMenu,
	Dialog,
	Elem,
	EmptyState,
	FormDialog,
	Input,
	Link,
	Notify,
	SectionLabel,
	Toolbar,
	View,
	failureReason,
	styled,
} from '@vanilla-bean/components';

import {
	createAlbum,
	createSong,
	deleteSong,
	getAlbums,
	getSongs,
	listBackups,
	restoreBackup,
	updateSong,
	uploadAudio,
} from '../api';
import { remapRecordings, unpackSong } from '../engine/songFile';
import { SONG_TYPES, guidedSong } from '../engine/guide';
import { applyRolledSong, createSong as starterSong } from '../engine/song';
import { isArcade, arcadeButton } from '../arcadeMode';
import coverEditor from '../Cover/CoverEditor';
import { renderCover } from '../Cover/render';
import { paths } from '../paths';

const Grid = styled(
	Component,
	({ space }) => `
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: ${space.md};
		padding-block: ${space.lg};
	`,
);

const SongCard = styled(
	Card,
	({ colors, fontSize, space }) => `
		display: flex;
		flex-direction: column;
		gap: ${space.xs};
		color: inherit;
		text-decoration: none;

		& .name {
			font-size: ${fontSize.lg};
			font-weight: bold;
		}

		& .detail {
			font-size: ${fontSize.sm};
			color: ${colors.muted};
		}

		& canvas {
			width: 100%;
			aspect-ratio: 1;
			border-radius: 8px;
			margin-bottom: ${space.xs};
		}

		& .no-cover {
			aspect-ratio: 1;
			border-radius: 8px;
			display: flex;
			align-items: center;
			justify-content: center;
			font-size: 3.5em;
			margin-bottom: ${space.xs};
			background: ${colors.alpha(colors.white, 0.06)};
		}

		& .bars {
			display: flex;
			gap: 3px;
			height: 18px;
			align-items: end;
			margin-top: ${space.sm};
		}

		& .bars span {
			flex: 1;
			border-radius: 2px;
		}
	`,
);

const nameField = { key: 'name', label: 'Song name', validate: name => (name.trim() ? null : 'Give it a name') };

const funNames = ['Banana Boogie', 'Space Cats', 'Rainy Day Groove', 'Dino Stomp', 'Pizza Party', 'Robot Dance'];

const newSongDialog = () =>
	new FormDialog({
		header: 'New song',
		saveLabel: 'Make it',
		inputs: [nameField, { key: 'rolled', label: 'Start with a rolled-up song (drums, bass, chords and melody)' }],
		data: { name: funNames[Math.floor(Math.random() * funNames.length)], rolled: false },
		onSave: async ({ name, rolled }) => {
			const song = rolled ? applyRolledSong(starterSong()) : starterSong();
			const result = await createSong({ body: { name, song, updated: Date.now() } });
			if (result.status === 'success') window.location.hash = `#${paths.song(result.body.id)}`;
			return result;
		},
	});

const TypeGrid = styled(
	Component,
	({ fontSize, space }) => `
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: ${space.md};
		min-width: min(560px, 86vw);

		& button.song-type {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: ${space.xs};
			padding: ${space.lg} ${space.md};
			font-size: ${fontSize.lg};
			white-space: normal;
			text-align: center;
		}

		& button .emoji {
			font-size: 2.6em;
			line-height: 1;
		}
	`,
);

/** Arcade mode's new song: pick what kind, and the studio walks you through making each part of it */
const songTypeDialog = () => {
	let making = false;
	const dialog = new Dialog({
		header: 'What kind of song?',
		size: 'fit',
		body: new TypeGrid({
			append: Object.entries(SONG_TYPES).map(
				([id, { emoji, label }]) =>
					new Button({
						addClass: 'song-type',
						append: [new Component({ tag: 'span', addClass: 'emoji', textContent: emoji }), label],
						onPointerPress: async () => {
							if (making) return;
							making = true;
							const name = funNames[Math.floor(Math.random() * funNames.length)];
							const result = await createSong({ body: { name, song: guidedSong(id), updated: Date.now() } });
							if (result.status !== 'success') {
								making = false;
								new Notify({ intent: 'danger', content: `Couldn't make the song: ${failureReason(result)}` });
								return;
							}
							dialog.close();
							window.location.hash = `#${paths.song(result.body.id)}`;
						},
					}),
			),
		}),
		buttons: ['Not now'],
		onButtonPress: ({ closeDialog }) => closeDialog(),
	});
	return dialog;
};

const startSong = () => (isArcade() ? songTypeDialog() : newSongDialog());

/** Brings in a song saved on another computer: its recordings stored here first, then the song pointing at them */
export const importSongFile = async file => {
	try {
		const { name, song, files } = unpackSong(await file.arrayBuffer());
		const ids = new Map();
		for (const [id, bytes] of files) ids.set(id, await uploadAudio(new Blob([bytes])));
		const result = await createSong({
			body: {
				name: name || file.name.replace(/\.adawable$/, ''),
				song: remapRecordings(song, ids),
				updated: Date.now(),
			},
		});
		if (result.status === 'error') throw new Error(failureReason(result));
		new Notify({ intent: 'success', content: `Opened ${name}` });
		window.location.hash = `#${paths.song(result.body.id)}`;
	} catch (error) {
		new Notify({ intent: 'danger', content: `Couldn't open ${file.name}: ${error.message}` });
	}
};

export default class SongList extends View {
	build() {
		document.title = 'adawable';

		const openButton = new Button({
			icon: 'folder-open',
			textContent: 'Open a song file',
			variant: 'flat',
			addClass: 'full-studio',
		});
		new Input({
			type: 'file',
			accept: '.adawable',
			style: { display: 'none' },
			'aria-label': 'Song file',
			dropZone: openButton,
			onFiles: ([file]) => file && importSongFile(file),
			appendTo: openButton,
		});

		const backupButton = new Button({
			icon: 'box-archive',
			textContent: 'Backup',
			variant: 'flat',
			addClass: 'full-studio',
			onPointerPress: () => this.openBackups(backupButton),
		});
		this.restoreInput = new Input({
			type: 'file',
			accept: '.adawable-backup',
			style: { display: 'none' },
			'aria-label': 'Backup file',
			onFiles: ([file]) => file && this.restore(file),
			appendTo: this,
		});
		this.backupMenu = new ContextMenu({ items: [] });
		this.addCleanup('backupMenu', () => this.backupMenu.destroy());

		new Toolbar({
			variant: 'bar',
			heading: 'adawable',
			append: [
				arcadeButton(),
				new Link({
					icon: 'paw',
					variant: 'flat',
					textContent: 'Field recorder',
					href: `#${paths.field}`,
					tooltip: false,
				}),
				openButton,
				backupButton,
				new Button({
					icon: 'compact-disc',
					textContent: 'New album',
					variant: 'flat',
					onPointerPress: () => this.newAlbum(),
				}),
				new Button({ icon: 'plus', textContent: 'New song', onPointerPress: startSong }),
			],
			appendTo: this,
		});

		this.content = new Content({ column: true, appendTo: this });
		this.show(new EmptyState({ loading: true }));
		this.load();
	}

	show(content) {
		this.content.options.content = content;
	}

	async load() {
		const [result, albums] = await Promise.all([getSongs(), getAlbums()]);
		this.albums = albums.status === 'success' ? albums.body.sort((a, b) => (b.updated || 0) - (a.updated || 0)) : [];

		if (result.status === 'error') {
			this.show(
				new EmptyState({
					icon: 'triangle-exclamation',
					title: "Couldn't load your songs",
					message: failureReason(result),
					action: { textContent: 'Try again', onPointerPress: () => this.load() },
				}),
			);
			return;
		}

		if (albums.status === 'error')
			new Notify({ intent: 'danger', content: `Couldn't load your albums: ${failureReason(albums)}`, anchor: false });

		const songs = result.body.sort((a, b) => (b.updated || 0) - (a.updated || 0));

		if (!songs.length) {
			this.show(
				new EmptyState({
					icon: 'music',
					title: 'No songs yet',
					message: 'Start one and there will be a beat waiting for you.',
					action: { textContent: 'Make a song', onPointerPress: startSong },
				}),
			);
			return;
		}

		const shelf = this.albums.length
			? [
					new SectionLabel({ textContent: 'Albums' }),
					new Grid({ append: this.albums.map(album => this.albumCard(album)) }),
					new SectionLabel({ textContent: 'Songs' }),
				]
			: [];
		this.show(
			new Component({
				style: { paddingTop: '18px' },
				append: [...shelf, new Grid({ append: songs.map(song => this.card(song)) })],
			}),
		);
	}

	albumCard(album) {
		const art = album.cover
			? new Elem({ tag: 'canvas', role: 'img', 'aria-label': `${album.name} cover` })
			: new Component({ addClass: 'no-cover', textContent: '💿' });
		if (album.cover) renderCover(art.elem, album.cover, 240);
		return new SongCard(
			{ tag: 'a', href: `#${paths.album(album.id)}` },
			art,
			new Component({ addClass: 'name', textContent: album.name }),
			new Component({
				addClass: 'detail',
				textContent: `Album · ${album.songIds.length} song${album.songIds.length === 1 ? '' : 's'}`,
			}),
		);
	}

	newAlbum() {
		new FormDialog({
			header: 'New album',
			saveLabel: 'Make it',
			inputs: [{ key: 'name', label: 'Album name', validate: name => (name.trim() ? null : 'Give it a name') }],
			data: { name: 'Our First Record' },
			onSave: async ({ name }) => {
				const result = await createAlbum({ body: { name: name.trim(), songIds: [], updated: Date.now() } });
				if (result.status === 'success') window.location.hash = `#${paths.album(result.body.id)}`;
				return result;
			},
		});
	}

	card(song) {
		const tracks = song.song?.tracks || [];
		const cover = song.song?.cover;
		const art = cover && new Elem({ tag: 'canvas', 'aria-label': `${song.name} cover`, role: 'img' });
		if (art) renderCover(art.elem, cover, 240);
		const card = new SongCard(
			{ tag: 'a', href: `#${paths.song(song.id)}`, accent: tracks[0]?.color },
			art,
			new Component({ addClass: 'name', textContent: song.name }),
			new Component({
				addClass: 'detail',
				textContent: `${tracks.length} tracks · ${song.song?.bpm || 100} bpm${song.updated ? ` · ${new Date(song.updated).toLocaleDateString()}` : ''}`,
			}),
			new Component({
				addClass: 'bars',
				append: tracks.map(
					track =>
						new Component({
							tag: 'span',
							style: { background: track.color, height: `${30 + Math.min(70, track.clips.length * 15)}%` },
						}),
				),
			}),
		);

		const menu = new ContextMenu({
			items: [
				{ textContent: cover ? 'Change the cover' : 'Draw a cover', onPointerPress: () => this.drawCover(song) },
				...(isArcade()
					? []
					: [
							{ textContent: 'Rename', onPointerPress: () => this.rename(song) },
							{ textContent: 'Delete', onPointerPress: () => this.remove(song) },
						]),
			],
		});
		const open = event => {
			event.preventDefault();
			menu.open({ x: event.clientX, y: event.clientY });
		};
		card.on({ targetEvent: 'contextmenu', callback: open });
		card.onLongPress(open);

		return card;
	}

	/** Download a backup of everything now, restore one, or fetch one of the nightly backups */
	async openBackups(anchor) {
		let nightly;
		try {
			nightly = await listBackups();
		} catch (error) {
			new Notify({ intent: 'danger', content: `Couldn't list the backups: ${error.message}` });
			return;
		}
		const megabytes = size => `${(size / 1024 / 1024).toFixed(size < 1024 * 1024 ? 2 : 1)} MB`;
		const save = (href, name) => Object.assign(document.createElement('a'), { href, download: name }).click();
		this.backupMenu.options.items = [
			{
				textContent: 'Download a backup now',
				detail: 'Every song, album, sound and recording in one file',
				onPointerPress: () => save('/api/backup', ''),
			},
			{
				textContent: 'Restore from a backup',
				detail: 'Adds what it has; nothing here is changed',
				onPointerPress: () => this.restoreInput.elem.click(),
			},
			{ heading: nightly.length ? 'Nightly backups' : 'No nightly backups yet' },
			...nightly.map(({ name, size, made }) => ({
				textContent: new Date(made).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
				detail: megabytes(size),
				onPointerPress: () => save(`/api/backups/${name}`, name),
			})),
		];
		this.backupMenu.open({ anchor });
	}

	async restore(file) {
		try {
			const added = await restoreBackup(file);
			const parts = [
				['songs', 'song'],
				['albums', 'album'],
				['sounds', 'sound'],
				['recordings', 'recording'],
			]
				.filter(([key]) => added[key])
				.map(([key, one]) => `${added[key]} ${added[key] === 1 ? one : key}`);
			new Notify({
				intent: 'success',
				content: parts.length
					? `Restored ${parts.join(', ')}${added.skipped ? ` (${added.skipped} already here)` : ''}`
					: 'Everything in that backup is already here',
			});
			this.load();
		} catch (error) {
			new Notify({ intent: 'danger', content: `Couldn't restore ${file.name}: ${error.message}` });
		}
	}

	drawCover(song) {
		coverEditor({
			cover: song.song?.cover,
			title: `A cover for ${song.name}`,
			onSave: async cover => {
				const result = await updateSong(song.id, {
					body: { song: { ...song.song, cover }, updated: Date.now(), _v: song._v },
				});
				if (result.status === 'success') this.load();
				return result;
			},
		});
	}

	rename(song) {
		new FormDialog({
			header: 'Rename song',
			inputs: [nameField],
			data: { name: song.name },
			onSave: async ({ name }) => {
				const result = await updateSong(song.id, { body: { name, _v: song._v } });
				if (result.status === 'success') this.load();
				return result;
			},
		});
	}

	async remove(song) {
		const confirmed = await Dialog.confirm({
			header: `Delete "${song.name}"?`,
			body: "It's gone for good, recordings and all.",
			confirmLabel: 'Delete',
			intent: 'danger',
		});
		if (!confirmed) return;

		const result = await deleteSong(song.id);
		if (result.status === 'error')
			new Notify({ intent: 'danger', content: `Couldn't delete it: ${failureReason(result)}` });
		this.load();
	}
}
