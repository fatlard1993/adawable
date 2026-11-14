import { mkdir } from 'fs/promises';
import path from 'path';

import { requestMatch } from '@vanilla-bean/components/app';

const id = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Recordings as files: POST the bytes, GET them back by id */
export default function audioRoutes(folder) {
	const ready = mkdir(folder, { recursive: true });

	return async request => {
		if (requestMatch('POST', '/api/audio', request)) {
			await ready;
			const name = id();
			await Bun.write(path.join(folder, name), await request.arrayBuffer());
			return Response.json({ id: name }, { status: 201 });
		}

		const match = requestMatch('GET', '/api/audio/:id', request);
		if (match) {
			if (!/^[a-z0-9]+$/.test(match.id)) return Response.json({ error: 'Not found' }, { status: 404 });
			const file = Bun.file(path.join(folder, match.id));
			if (!(await file.exists())) return Response.json({ error: 'Not found' }, { status: 404 });
			return new Response(file, { headers: { 'cache-control': 'max-age=31536000, immutable' } });
		}
	};
}
