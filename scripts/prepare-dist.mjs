// Prepares the client for the native shell.
//
// Run after `node build full`. It:
//   1. checks that the built client is complete,
//   2. writes index.html from index-new.html with the native theme, native UI
//      and bootstrap,
//   3. points the animated-sprite data at the live site (it is too large to bundle).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const client = path.join(root, 'play.pokemonshowdown.com');

const required = [
	'index-new.html',
	'js/client-main.js',
	'js/battle.js',
	'js/lib/preact.min.js',
	'data/pokedex.js',
	'data/moves.js',
	'data/typechart.js',
	'data/text/en.js',
	'style/client2.css',
];
const missing = required.filter(f => !fs.existsSync(path.join(client, f)));
if (missing.length) {
	console.error('The client build is incomplete. Missing:\n  ' + missing.join('\n  '));
	console.error('Run `node build full` first (see README).');
	process.exit(1);
}

// Native scripts and styles ship with the repo and are copied next to the client.
fs.mkdirSync(path.join(client, 'native'), { recursive: true });
fs.copyFileSync(path.join(root, 'scripts', 'native-bootstrap.js'), path.join(client, 'native', 'bootstrap.js'));
fs.copyFileSync(path.join(root, 'scripts', 'native-shell.js'), path.join(client, 'native', 'native-shell.js'));
fs.copyFileSync(path.join(root, 'scripts', 'native-shell.css'), path.join(client, 'style', 'native-shell.css'));
fs.copyFileSync(path.join(root, 'scripts', 'native-ui.js'), path.join(client, 'native', 'native-ui.js'));
fs.copyFileSync(path.join(root, 'scripts', 'native-ui.css'), path.join(client, 'style', 'native-ui.css'));

let html = fs.readFileSync(path.join(client, 'index-new.html'), 'utf8');

// 1. Theme stylesheets, after the client's own styles so they can override them.
html = html.replace(
	'<link rel="stylesheet" href="/style/teambuilder.css?" />',
	'<link rel="stylesheet" href="/style/teambuilder.css?" />\n' +
	'\t<link rel="stylesheet" href="/style/native-theme.css?" />\n' +
	'\t<link rel="stylesheet" href="/style/native-shell.css?" />\n' +
	'\t<link rel="stylesheet" href="/style/native-ui.css?" />'
);

// 2. Theme choice from the app, available before anything else runs.
html = html.replace(
	'<meta name="robots" content="noindex" />',
	'<meta name="robots" content="noindex" />\n\t<script>window.__PSNATIVE__ = window.__PSNATIVE__ || {};</script>'
);

// 3. Animated sprite metadata comes from the live site rather than being bundled.
html = html
	.replace('<script defer src="/data/pokedex-mini.js?"></script>',
		'<script defer src="https://play.pokemonshowdown.com/data/pokedex-mini.js"></script>')
	.replace('<script defer src="/data/pokedex-mini-bw.js?"></script>',
		'<script defer src="https://play.pokemonshowdown.com/data/pokedex-mini-bw.js"></script>');

// 4. Native UI and bootstrap run last, once the client is up.
html = html.replace(
	'</body></html>',
	'\t<script defer src="/native/native-shell.js"></script>\n' +
	'\t<script defer src="/native/native-ui.js"></script>\n' +
	'\t<script defer src="/native/bootstrap.js"></script>\n\n</body></html>'
);

fs.writeFileSync(path.join(client, 'index.html'), html);
console.log('Native entry page written: play.pokemonshowdown.com/index.html');
