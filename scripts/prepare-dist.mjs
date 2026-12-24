// Prepares the client for the native shell.
//
// Run after `node build full`. It:
//   1. checks that the built client is complete,
//   2. writes index.html from index-new.html with the native theme, native UI
//      and bootstrap,
//   3. points the animated-sprite data at the live site (it is too large to bundle).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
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

// Ability descriptions come from the Showdown server's text data (the client
// data file only has names and ratings). The server checkout is optional, so a
// build without it still works but has no ability descriptions.
const abilityTextOut = path.join(client, 'data', 'native-abilities.js');
let abilityTextWritten = false;
try {
	const serverAbilityText = path.join(root, 'caches', 'pokemon-showdown', 'dist', 'data', 'text', 'abilities.js');
	if (fs.existsSync(serverAbilityText)) {
		const load = createRequire(import.meta.url);
		const text = load(serverAbilityText).AbilitiesText || {};
		const out = {};
		for (const id of Object.keys(text)) {
			const entry = text[id];
			if (!entry) continue;
			const row = { name: entry.name || '', shortDesc: entry.shortDesc || '', desc: entry.desc || '' };
			for (const key of Object.keys(entry)) {
				if (/^gen\d+$/.test(key)) {
					const g = entry[key] || {};
					row[key] = { shortDesc: g.shortDesc || '', desc: g.desc || '' };
				}
			}
			out[id] = row;
		}
		fs.writeFileSync(abilityTextOut, 'window.BattleAbilitiesText = ' + JSON.stringify(out) + ';\n');
		abilityTextWritten = true;
		console.log('Wrote data/native-abilities.js (' + Object.keys(out).length + ' abilities, from Pokémon Showdown)');
	}
} catch (err) {
	console.warn('Could not generate ability text from the Showdown server data: ' + err.message);
}
if (!abilityTextWritten) {
	fs.writeFileSync(abilityTextOut, 'window.BattleAbilitiesText = {};\n');
}

// Move descriptions (shortDesc/desc) also live only in the Showdown server text
// data. They are used by the Pokédex move list when a move is expanded.
const moveTextOut = path.join(client, 'data', 'native-moves.js');
let moveTextWritten = false;
try {
	const serverMoveText = path.join(root, 'caches', 'pokemon-showdown', 'dist', 'data', 'text', 'moves.js');
	if (fs.existsSync(serverMoveText)) {
		const load = createRequire(import.meta.url);
		const text = load(serverMoveText).MovesText || {};
		const out = {};
		for (const id of Object.keys(text)) {
			const entry = text[id];
			if (!entry) continue;
			const row = { name: entry.name || '', shortDesc: entry.shortDesc || '', desc: entry.desc || '' };
			for (const key of Object.keys(entry)) {
				if (/^gen\d+$/.test(key)) {
					const g = entry[key] || {};
					row[key] = { shortDesc: g.shortDesc || '', desc: g.desc || '' };
				}
			}
			out[id] = row;
		}
		fs.writeFileSync(moveTextOut, 'window.BattleMovesText = ' + JSON.stringify(out) + ';\n');
		moveTextWritten = true;
		console.log('Wrote data/native-moves.js (' + Object.keys(out).length + ' moves, from Pokémon Showdown)');
	}
} catch (err) {
	console.warn('Could not generate move text from the Showdown server data: ' + err.message);
}
if (!moveTextWritten) {
	fs.writeFileSync(moveTextOut, 'window.BattleMovesText = {};\n');
}

// Native scripts and styles ship with the repo and are copied next to the client.
fs.mkdirSync(path.join(client, 'native'), { recursive: true });
fs.copyFileSync(path.join(root, 'scripts', 'native-bootstrap.js'), path.join(client, 'native', 'bootstrap.js'));
fs.copyFileSync(path.join(root, 'scripts', 'native-shell.js'), path.join(client, 'native', 'native-shell.js'));
fs.copyFileSync(path.join(root, 'scripts', 'native-shell.css'), path.join(client, 'style', 'native-shell.css'));
fs.copyFileSync(path.join(root, 'scripts', 'native-ui.js'), path.join(client, 'native', 'native-ui.js'));
fs.copyFileSync(path.join(root, 'scripts', 'native-ui.css'), path.join(client, 'style', 'native-ui.css'));
fs.copyFileSync(path.join(root, 'scripts', 'native-3d.js'), path.join(client, 'native', 'native-3d.js'));
fs.copyFileSync(path.join(root, 'scripts', 'native-battle.js'), path.join(client, 'native', 'native-battle.js'));

// three.js (MIT) and the 3D battle model pack ship under /native/three and
// /native/pokemon3d. See vendor/pokemon3d/README.md for the model source.
const threeSrc = path.join(root, 'vendor', 'three');
if (fs.existsSync(threeSrc)) {
	fs.rmSync(path.join(client, 'native', 'three'), { recursive: true, force: true });
	fs.cpSync(threeSrc, path.join(client, 'native', 'three'), { recursive: true });
}
const packSrc = path.join(root, 'vendor', 'pokemon3d');
if (fs.existsSync(packSrc)) {
	fs.rmSync(path.join(client, 'native', 'pokemon3d'), { recursive: true, force: true });
	fs.cpSync(packSrc, path.join(client, 'native', 'pokemon3d'), { recursive: true });
	console.log('Copied 3D battle sprite pack (' + fs.readdirSync(packSrc).length + ' files)');
}

// Battle arena pictures: the Pokémon Sword/Shield stadium screenshots
// (vendor/arenas). scripts/native-3d.js picks one per battle and draws it
// behind the 3D models.
const arenaSrc = path.join(root, 'vendor', 'arenas');
const arenaDest = path.join(client, 'native', 'arenas');
if (fs.existsSync(arenaSrc)) {
	fs.rmSync(arenaDest, { recursive: true, force: true });
	fs.mkdirSync(arenaDest, { recursive: true });
	for (const name of fs.readdirSync(arenaSrc)) {
		if (!/\.(jpe?g|png|webp)$/i.test(name)) continue;
		fs.copyFileSync(path.join(arenaSrc, name), path.join(arenaDest, name));
	}
	console.log('Copied battle arena pictures');
}

// Showdex (standalone build) ships under /showdex. It is Showdex v1.4.2
// (AGPL-3.0): see vendor/showdex/README-native.md for the source and changes.
const showdexSrc = path.join(root, 'vendor', 'showdex');
const showdexDest = path.join(client, 'showdex');
if (fs.existsSync(showdexSrc)) {
	fs.rmSync(showdexDest, { recursive: true, force: true });
	fs.cpSync(showdexSrc, showdexDest, { recursive: true });
}

// Cache token for the native scripts and styles: changes with every edit, so a
// preview browser or CDN never serves an old copy.
const assetToken = '2.0.0-' + crypto.createHash('sha1')
	.update(['native-battle.js', 'native-3d.js', 'native-shell.js', 'native-ui.js', 'native-shell.css', 'native-ui.css']
		.map((name) => fs.readFileSync(path.join(root, 'scripts', name))).join('')).digest('hex').slice(0, 8);

// The 3D module is loaded by a dynamic import, so give it the same cache
// token in the copied client file.
{
	const uiFile = path.join(client, 'native', 'native-ui.js');
	const uiSrc = fs.readFileSync(uiFile, 'utf8');
	const uiOut = uiSrc.replace("import('/native/native-3d.js')", "import('/native/native-3d.js?v=" + assetToken + "')");
	if (uiOut !== uiSrc) fs.writeFileSync(uiFile, uiOut);
	const battleFile = path.join(client, 'native', 'native-battle.js');
	const bSrc = fs.readFileSync(battleFile, 'utf8');
	const bOut = bSrc.split("from './native-3d.js'").join("from './native-3d.js?v=" + assetToken + "'");
	if (bOut !== bSrc) fs.writeFileSync(battleFile, bOut);
}

let html = fs.readFileSync(path.join(client, 'index-new.html'), 'utf8');

// 1. Theme stylesheets, after the client's own styles so they can override them.
html = html.replace(
	'<link rel="stylesheet" href="/style/teambuilder.css?" />',
	'<link rel="stylesheet" href="/style/teambuilder.css?" />\n' +
	'\t<link rel="stylesheet" href="/style/native-theme.css?v=' + assetToken + '" />\n' +
	'\t<link rel="stylesheet" href="/style/native-shell.css?v=' + assetToken + '" />\n' +
	'\t<link rel="stylesheet" href="/style/native-ui.css?v=' + assetToken + '" />'
);

// 1a. Import map for the bundled three.js module (3D battle sprites).
html = html.replace(
	'</head>',
	'\t<script type="importmap">{"imports":{"three":"/native/three/three.module.min.js"}}</script>\n</head>'
);

// 1b. Fonts used by Showdex (it falls back to system fonts when offline).
html = html.replace(
	'</head>',
	'\t<link rel="preconnect" href="https://fonts.googleapis.com">\n' +
	'\t<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Work+Sans:ital,wght@0,100..900;1,100..900&display=swap">\n' +
	'\t<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fira+Code:wght@300;400;500;600;700&display=swap">\n</head>'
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
	'\t<script defer src="/data/native-abilities.js"></script>\n' +
	'\t<script defer src="/data/native-moves.js"></script>\n' +
	'\t<script defer src="/native/native-battle.js?v=' + assetToken + '"></script>\n' +
	'\t<script defer src="/native/native-shell.js?v=' + assetToken + '"></script>\n' +
	'\t<script defer src="/native/native-ui.js?v=' + assetToken + '"></script>\n' +
	'\t<script defer src="/native/bootstrap.js?v=' + assetToken + '"></script>\n\n</body></html>'
);

fs.writeFileSync(path.join(client, 'index.html'), html);
console.log('Native entry page written: play.pokemonshowdown.com/index.html');
