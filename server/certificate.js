import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';

/** The names the certificate vouches for: this machine by name and by each home-network address */
export const subjectNames = addresses =>
	['DNS:localhost', 'IP:127.0.0.1', ...addresses.map(address => `IP:${address}`)].join(',');

/**
 * A certificate of its own, so phones can open a secure page here and use their microphones. It's made with openssl
 * when there is none, and again only when this machine turns up at an address it doesn't cover yet (keeping the old
 * ones). Browsers warn about it the first time: it vouches for itself, not through anyone they know.
 */
export const ensureCertificate = (folder, addresses) => {
	mkdirSync(folder, { recursive: true });
	const certPath = path.join(folder, 'cert.pem');
	const keyPath = path.join(folder, 'key.pem');
	const namesPath = path.join(folder, 'names.txt');
	const stored = existsSync(namesPath) ? readFileSync(namesPath, 'utf8').split(',') : [];
	const covered = subjectNames(addresses)
		.split(',')
		.every(name => stored.includes(name));
	const names = [...new Set([...stored, ...subjectNames(addresses).split(',')])].join(',');

	if (!(covered && existsSync(certPath) && existsSync(keyPath))) {
		const made = Bun.spawnSync([
			'openssl',
			'req',
			'-x509',
			'-newkey',
			'rsa:2048',
			'-nodes',
			'-sha256',
			'-days',
			'3650',
			'-keyout',
			keyPath,
			'-out',
			certPath,
			'-subj',
			'/CN=adawable',
			'-addext',
			`subjectAltName=${names}`,
		]);
		if (made.exitCode !== 0) throw new Error(`openssl could not make a certificate: ${made.stderr.toString().trim()}`);
		writeFileSync(namesPath, names);
	}

	return { cert: readFileSync(certPath, 'utf8'), key: readFileSync(keyPath, 'utf8') };
};
