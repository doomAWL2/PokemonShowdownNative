// Builds the Chrome / Edge extension into dist/extension and zips it.
//
// Usage: node extension/build.mjs
//
// The extension reuses the native scripts and styles from scripts/ and
// play.pokemonshowdown.com/style/native-theme.css, so there is only one copy
// of the code to edit. The version comes from src-tauri/tauri.conf.json.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ext = path.join(root, 'extension');
const dist = path.join(root, 'dist', 'extension');
const config = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'));
const version = String(config.version || '0.0.0');
const required = ['manifest.json', 'background.js', 'bridge.js', 'extension.css'];
for (const f of required) {
	if (!fs.existsSync(path.join(ext, f))) {
		console.error('Missing extension file: extension/' + f);
		process.exit(1);
	}
}

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'data'), { recursive: true });
fs.mkdirSync(path.join(dist, 'icons'), { recursive: true });

// Shared code from the native app.
const copies = [
	['scripts/native-shell.js', 'native-shell.js'],
	['scripts/native-battle.js', 'native-battle.js'],
	['scripts/native-ui.js', 'native-ui.js'],
	['scripts/native-shell.css', 'native-shell.css'],
	['scripts/native-ui.css', 'native-ui.css'],
	['play.pokemonshowdown.com/style/native-theme.css', 'native-theme.css'],
];
for (const [from, to] of copies) {
	const src = path.join(root, from);
	if (!fs.existsSync(src)) {
		console.error('Missing shared file: ' + from);
		process.exit(1);
	}
	fs.copyFileSync(src, path.join(dist, to));
}

// Extension-only files.
for (const f of ['background.js', 'bridge.js', 'extension.css']) {
	fs.copyFileSync(path.join(ext, f), path.join(dist, f));
}
for (const f of fs.readdirSync(path.join(ext, 'data'))) {
	if (f.endsWith('.js')) fs.copyFileSync(path.join(ext, 'data', f), path.join(dist, 'data', f));
}
for (const f of fs.readdirSync(path.join(ext, 'icons'))) {
	if (f.endsWith('.png')) fs.copyFileSync(path.join(ext, 'icons', f), path.join(dist, 'icons', f));
}

// Manifest with the current version.
const manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
manifest.version = version.replace(/^v/i, '');
fs.writeFileSync(path.join(dist, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

// Page bootstrap: tells the shared scripts that this is the extension build.
fs.writeFileSync(
	path.join(dist, 'config.js'),
	'window.__PSNATIVE__ = ' + JSON.stringify({
		version: manifest.version,
		platform: 'Chrome extension',
		extension: true,
	}) + ';\n'
);

// Zip with manifest.json at the root, ready for "Load unpacked" after unzip
// or for upload to the Chrome Web Store developer dashboard.
const zipName = 'ShowdownBrowserExtentionUI.zip';
const zipPath = path.join(root, 'dist', zipName);
fs.rmSync(zipPath, { force: true });
const zipped = spawnSync('zip', ['-r', '-q', zipPath, '.'], { cwd: dist, stdio: 'inherit' });
if (zipped.status !== 0) {
	console.warn('Could not create ' + zipName + '. The unpacked extension is in dist/extension.');
	process.exit(1);
}

console.log('Extension built: dist/extension');
console.log('Zip: dist/' + zipName);
