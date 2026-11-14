/** A canvas that takes every drawing call and draws nothing, for pages that paint while under test */
export const silentCanvas = () => {
	const context = new Proxy({}, { get: (target, key) => (key in target ? target[key] : () => {}), set: () => true });
	HTMLCanvasElement.prototype.getContext = () => context;
	return context;
};

/** Waits until a page has finished what it loads on its own, or gives up after half a second */
export const waitFor = async (ready, tries = 50) => {
	for (let attempt = 0; attempt < tries && !ready(); attempt++) await new Promise(resolve => setTimeout(resolve, 10));
};

export const json = (body, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
