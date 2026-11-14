import { Button, Component, ContextMenu, Input, Select, styled } from '@vanilla-bean/components';

import { LINES, drawnLines } from '../engine/automation';
import { TRACK_KINDS } from '../engine/song';

import { isKidMode } from '../kidMode';
import { ROW_HEIGHT, holdForMenu } from './canvas';

import { chooseInstrument, inputOptions, inputValue, instrumentOptions, instrumentValue } from './choices';
import trackSettings from './TrackSettings';

const Header = styled(
	Component,
	({ colors, fontSize, space }) => `
		position: relative;
		box-sizing: border-box;
		height: ${ROW_HEIGHT}px;
		padding: ${space.xs} ${space.sm} ${space.xs} 14px;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: ${space.xs};
		border-bottom: 1px solid ${colors.border};
		cursor: pointer;

		&.selected {
			background: ${colors.alpha(colors.white, 0.07)};
		}

		& .stripe {
			position: absolute;
			left: 0;
			top: 0;
			bottom: 0;
			width: 8px;
			background: var(--track-color);
			opacity: 0.5;
		}

		& .meter {
			position: absolute;
			left: 0;
			bottom: 0;
			width: 8px;
			height: 0;
			background: var(--track-color);
			box-shadow: 0 0 8px var(--track-color);
		}

		& .row {
			display: flex;
			align-items: center;
			gap: ${space.xs};
			min-width: 0;
		}

		& .name {
			flex: 1;
			min-width: 0;
			justify-content: flex-start;
			overflow: hidden;
			white-space: nowrap;
			text-overflow: ellipsis;
			font-weight: bold;
		}

		& select {
			flex: 1;
			min-width: 0;
			font-size: ${fontSize.sm};
			padding-block: 2px;
		}

		& .arm[aria-pressed='true'] {
			color: ${colors.red};
		}

		& input[type='range'] {
			width: 64px;
			accent-color: var(--track-color);
		}

	`,
);

export default class TrackHeader extends Component {
	static schema = { studio: {}, track: {}, selected: {} };

	build() {
		const { studio, track, selected } = this.options;
		const element = new Header({ appendTo: this, addClass: selected ? 'selected' : '' });
		element.elem.style.setProperty('--track-color', track.color);

		new Component({ addClass: 'stripe', appendTo: element });
		this.level = new Component({ addClass: 'meter', appendTo: element });

		new Component({
			addClass: 'row',
			appendTo: element,
			append: [
				new Button({
					addClass: 'name',
					variant: 'flat',
					size: 'small',
					icon: TRACK_KINDS[track.kind].icon,
					textContent: track.name,
					tooltip: isKidMode() ? track.name : 'Track settings',
					onPointerPress: () => !isKidMode() && trackSettings(studio, track),
				}),
				new Button({
					variant: 'flat',
					size: 'small',
					textContent: 'M',
					tooltip: 'Mute',
					pressed: track.mute,
					onPointerPress: () => studio.change(() => (track.mute = !track.mute), { structure: true }),
				}),
				(this.linesButton = new Button({
					addClass: 'grown-up',
					variant: 'flat',
					size: 'small',
					icon: 'chart-line',
					tooltip: 'Lines: draw volume, left/right, reverb or echo across the song',
					pressed: Boolean(studio.arrangement?.automating.has(track.id)),
					onPointerPress: () => {
						const shown = studio.arrangement.automating.get(track.id);
						const drawn = new Set(drawnLines(track).map(([key]) => key));
						this.linesMenu.options.items = [
							...Object.entries(LINES).map(([key, { label }]) => ({
								textContent: `${label} line`,
								detail: [shown === key ? 'showing' : '', drawn.has(key) ? 'drawn' : ''].filter(Boolean).join(' · '),
								onPointerPress: () => studio.arrangement.showLine(track.id, key),
							})),
							...(shown
								? [{ textContent: 'Hide the line', onPointerPress: () => studio.arrangement.showLine(track.id, null) }]
								: []),
						];
						this.linesMenu.open({ anchor: this.linesButton });
					},
				})),
				new Button({
					variant: 'flat',
					size: 'small',
					textContent: 'S',
					tooltip: 'Solo',
					pressed: track.solo,
					onPointerPress: () => studio.change(() => (track.solo = !track.solo), { structure: true }),
				}),
			],
		});

		let sliding = false;
		new Component({
			addClass: 'row',
			appendTo: element,
			append: [
				...(track.kind === 'audio' ? this.audioControls(studio, track) : []),
				track.kind === 'audio'
					? null
					: new Select({
							'aria-label': 'Instrument',
							options: instrumentOptions(track.kind, studio.sounds),
							value: instrumentValue(track),
							onChange: event => {
								chooseInstrument(studio, track, event.value);
								event.target?.blur();
							},
						}),
				new Input({
					type: 'range',
					'aria-label': 'Volume',
					title: 'Volume',
					min: 0,
					max: 100,
					value: Math.round(track.volume * 100),
					onInput: ({ value }) => {
						if (studio.writeLine(track, 'volume', Number(value) / 100)) return;
						if (!sliding) studio.checkpoint();
						sliding = true;
						track.volume = Number(value) / 100;
						studio.changed();
					},
					onChange: event => {
						sliding = false;
						studio.changed();
						event.target?.blur();
					},
				}),
			],
		});

		element.elem.addEventListener('pointerdown', event => {
			if (event.target.closest('button, select, input')) return;
			studio.select({
				trackId: track.id,
				clipId: studio.selection.trackId === track.id ? studio.selection.clipId : null,
			});
		});

		const menu = (this.menu = new ContextMenu({
			items: [
				{ textContent: 'Settings', onPointerPress: () => trackSettings(studio, track) },
				{ textContent: 'Duplicate track', onPointerPress: () => studio.duplicateTrack(track.id) },
				{ textContent: 'Delete track', onPointerPress: () => studio.deleteTrack(track.id) },
			],
		}));
		element.on({
			targetEvent: 'contextmenu',
			callback: event => {
				if (event.target.closest('select, input') || isKidMode()) return;
				event.preventDefault();
				menu.open({ x: event.clientX, y: event.clientY });
			},
		});
		holdForMenu(element.elem);
		this.linesMenu = new ContextMenu({ items: [] });
		this.addCleanup('menu', () => {
			menu.destroy();
			this.linesMenu.destroy();
		});
	}

	audioControls(studio, track) {
		const channels = Math.max(studio.engine.input?.channels || 2, (track.input?.channel ?? 0) + 1);
		return [
			new Select({
				'aria-label': 'Input channel',
				title: 'Which input of your interface this track records',
				options: inputOptions(channels),
				value: inputValue(track.input),
				onChange: ({ value }) =>
					studio.change(() => (track.input = { channel: Number.parseInt(value, 10), stereo: value.endsWith('s') })),
			}),
			new Button({
				addClass: 'arm',
				variant: 'flat',
				size: 'small',
				icon: 'circle-dot',
				tooltip: 'Record on this track',
				pressed: Boolean(track.armed),
				onPointerPress: () => studio.toggleTrackFlag(track, 'armed'),
			}),
			new Button({
				variant: 'flat',
				size: 'small',
				icon: 'headphones',
				tooltip: 'Hear this input live (use headphones with mics)',
				pressed: Boolean(track.monitor),
				onPointerPress: () => studio.toggleTrackFlag(track, 'monitor'),
			}),
		];
	}

	meter(level) {
		const height = Math.round(level * 100);
		if (height === this.shownLevel) return;
		this.shownLevel = height;
		this.level.elem.style.height = `${height}%`;
	}
}
