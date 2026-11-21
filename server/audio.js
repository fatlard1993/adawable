import { mkdir, rm } from 'fs/promises';
import path from 'path';

import { requestMatch } from '@vanilla-bean/components/app';

const id = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Keeps a recording's bytes in the folder, answering the id it's fetched back by */
export const saveRecording = async (folder, bytes) => {
	await mkdir(folder, { recursive: true });
	const name = id();
	await Bun.write(path.join(folder, name), bytes);
	return name;
};

/** Takes back a recording nothing points to */
export const dropRecording = (folder, id) =>
	/^[a-z0-9]+$/.test(id) ? rm(path.join(folder, id), { force: true }) : null;

/** Recordings as files: POST the bytes, GET them back by id */
export default function audioRoutes(folder) {
	return async request => {
		if (requestMatch('POST', '/api/audio', request))
			return Response.json({ id: await saveRecording(folder, await request.arrayBuffer()) }, { status: 201 });

		const match = requestMatch('GET', '/api/audio/:id', request);
		if (match) {
			if (!/^[a-z0-9]+$/.test(match.id)) return Response.json({ error: 'Not found' }, { status: 404 });
			const file = Bun.file(path.join(folder, match.id));
			if (!(await file.exists())) return Response.json({ error: 'Not found' }, { status: 404 });
			return new Response(file, { headers: { 'cache-control': 'max-age=31536000, immutable' } });
		}
	};
}
