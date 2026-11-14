import os from 'os';

import { requestMatch } from '@vanilla-bean/components/app';

/** This machine's addresses on the home network, for another screen to open */
export const lanAddresses = (interfaces = os.networkInterfaces()) =>
	Object.values(interfaces)
		.flat()
		.filter(entry => entry && entry.family === 'IPv4' && !entry.internal)
		.map(({ address }) => address);

/** A room per song: whatever one screen sends, the song's other screens get */
export default function live({ port, securePort = null }) {
	const rooms = new Map();

	return {
		route(request, server) {
			if (requestMatch('GET', '/api/address', request))
				return Response.json({ addresses: lanAddresses(), port, securePort });
			const match = requestMatch('GET', '/api/live/:id', request);
			if (!match) return undefined;
			const upgraded = server.upgrade(request, { data: { live: match.id } });
			return upgraded ? new Response(null, { status: 204 }) : new Response('Expected a websocket', { status: 400 });
		},

		websocket: {
			open(socket) {
				const room = rooms.get(socket.data.live) || new Set();
				room.add(socket);
				rooms.set(socket.data.live, room);
			},
			message(socket, raw) {
				for (const other of rooms.get(socket.data.live) || []) if (other !== socket) other.send(raw);
			},
			close(socket) {
				const room = rooms.get(socket.data.live);
				room?.delete(socket);
				if (!room?.size) rooms.delete(socket.data.live);
			},
		},
	};
}
