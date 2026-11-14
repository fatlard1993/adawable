import { FormDialog, Notify } from '@vanilla-bean/components';

import { deleteSection, duplicateSection, moveSection } from '../engine/arrange';
import { STEPS_PER_BAR } from '../engine/music';
import { addSection, findClip, sectionColor, sectionSpans } from '../engine/song';

export const sectionDialog = ({ header, name = '', onSave }) => {
	new FormDialog({
		header,
		inputs: [
			{
				key: 'name',
				label: 'Name',
				suggestions: ['Intro', 'Verse', 'Chorus', 'Bridge', 'Solo', 'Outro'],
				validate: value => (value.trim() ? null : 'Give it a name'),
			},
		],
		data: { name },
		onSave: ({ name: value }) => onSave(value.trim()),
	});
};

export const addSectionAt = (studio, bar) => {
	const spans = sectionSpans(studio.song);
	const guess = ['Verse', 'Chorus'][spans.filter(({ start }) => start < bar).length % 2];
	sectionDialog({
		header: `New section at bar ${bar + 1}`,
		name: guess,
		onSave: name => studio.change(song => addSection(song, bar, name)),
	});
};

export const renameSection = (studio, id) => {
	const section = studio.song.sections?.find(each => each.id === id);
	if (!section) return;
	sectionDialog({
		header: 'Rename section',
		name: section.name,
		onSave: name =>
			studio.change(song => {
				const target = song.sections.find(each => each.id === id);
				Object.assign(target, { name, color: sectionColor(name) });
			}),
	});
};

export const removeSection = (studio, id) => {
	studio.change(song => (song.sections = song.sections.filter(section => section.id !== id)));
};

export const loopSection = (studio, id) => {
	const section = sectionSpans(studio.song).find(each => each.id === id);
	if (!section) return;
	studio.change(song => (song.loop = { on: true, start: section.start, end: section.end }));
	studio.engine.seek(section.start * STEPS_PER_BAR);
};

/** Rearranges the song by its sections; every move is one undo, and a delete says so with Undo on hand */
export const arrangeSection = (studio, action, id) => {
	const name = studio.song.sections?.find(section => section.id === id)?.name;
	const before = JSON.stringify(studio.song);
	studio.engine.stop();
	studio.change(
		song => {
			if (action === 'duplicate') duplicateSection(song, id, studio.barSeconds);
			if (action === 'earlier') moveSection(song, id, -1, studio.barSeconds);
			if (action === 'later') moveSection(song, id, 1, studio.barSeconds);
			if (action === 'delete') deleteSection(song, id, studio.barSeconds);
		},
		{ structure: true },
	);
	if (JSON.stringify(studio.song) === before) {
		studio.history.withdraw();
		studio.transport.sync();
		new Notify({
			intent: 'warning',
			content: `${name} can't go ${action === 'earlier' ? 'any earlier' : 'any later'}`,
		});
		return;
	}
	if (!findClip(studio.song, studio.selection.clipId).clip) studio.select({ trackId: studio.selection.trackId });
	if (action === 'delete') {
		new Notify({
			intent: 'success',
			timeout: 10000,
			content: `Deleted ${name} and its music`,
			actions: [{ textContent: 'Undo', onPointerPress: () => studio.undo() }],
		});
	}
};
