/// <reference lib="dom" />

import '@vanilla-bean/components/test-setup.js';

/** Sockets in tests go nowhere: pages that talk to other screens open quietly */
global.WebSocket = class {
	static CONNECTING = 0;
	static OPEN = 1;
	static CLOSING = 2;
	static CLOSED = 3;
	readyState = 0;
	addEventListener() {}
	removeEventListener() {}
	send() {}
	close() {}
};
