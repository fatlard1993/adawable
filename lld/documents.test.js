import { readdirSync } from 'fs';
import path from 'path';

import { spawn } from 'bun';
import { describe, expect, test } from 'bun:test';

const documents = readdirSync(import.meta.dir).filter(name => name.endsWith('.lld.md'));

// A run to each document, so a rule that breaks is named by the test that fails
const run = async name => {
	const root = path.join(import.meta.dir, '..');
	const lldtdd = path.join(root, 'node_modules/.bin/lldtdd');
	const running = spawn([lldtdd, 'run', '--no-mutate', '--fail-on-pending', '--fail-on-weak', `lld/${name}`], {
		cwd: root,
		stderr: 'pipe',
	});
	const [out, err, exitCode] = await Promise.all([
		new Response(running.stdout).text(),
		new Response(running.stderr).text(),
		running.exited,
	]);
	return { exitCode, output: out + err };
};

describe('design documents', () => {
	test.concurrent.each(documents)(
		'%s holds',
		async name => {
			const { exitCode, output } = await run(name);
			if (exitCode) throw new Error(output);
			expect(output).toMatch(/[1-9]\d* passed, 0 failed/);
		},
		120000,
	);
});
