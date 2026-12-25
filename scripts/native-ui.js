// Pokémon Showdown! native UI features.
//
// Adds these things on top of the official client, without touching its code:
//   - a Pokédex overlay (search, stats, matchups, evolution),
//   - an interactive type chart overlay,
//   - a settings overlay with categories (appearance, audio, battle, chat,
//     updates, about),
//   - a GitHub update checker with a startup popup, and a release picker that
//     can install an older or newer version,
//   - a battle hover card with base stats, and a resizable battle controls bar.
//
// Everything here is prefixed "psn-" and exposed through window.PSNativeUI.
(function () {
	'use strict';

	var TYPES = [
		'Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice', 'Fighting', 'Poison', 'Ground',
		'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy',
	];

	var TYPE_COLORS = {
		Normal: '#90905f', Fire: '#d96a24', Water: '#4f7fd9', Electric: '#d4b21c',
		Grass: '#5fa63c', Ice: '#5fb6c4', Fighting: '#b3342f', Poison: '#8e3a8c',
		Ground: '#c39b48', Flying: '#8570d1', Psychic: '#d94b78', Bug: '#8a9c22',
		Rock: '#9a8830', Ghost: '#5d4880', Dragon: '#5a3ad1', Dark: '#5e4a3e',
		Steel: '#8b8fa6', Fairy: '#c46f9c',
	};

	var STAT_LABELS = [
		['hp', 'HP'], ['atk', 'Atk'], ['def', 'Def'], ['spa', 'SpA'], ['spd', 'SpD'], ['spe', 'Spe'],
	];

	var SPRITE_BASE = 'https://play.pokemonshowdown.com/sprites/';

	var state = {
		open: false,
		tab: 'dex',
		dexQuery: '',
		dexSelected: null,
		dexGen: 'auto',
		typeGen: 'auto',
		pdbSlugMap: null,
		pdbSlugPromise: null,
		pdbSlugWarming: false,
		dexInfo: null,
		dexInfoKey: null,
		dexInfoError: null,
		dexMoves: null,
		dexMovesKey: null,
		dexMovesLoading: false,
		dexMovesError: null,
		dexMoveTab: 'levelup',
		dexOpenMove: null,
		dexSpriteAnimated: true,
		learnsetsPromise: null,
		typeFocus: null,
		hoverEl: null,
		hoverTimer: null,
		hoverSpecies: null,
		mouseX: 0,
		mouseY: 0,
		iconMap: null,
		nameMap: null,
		entries: null,
		nativeSettings: null,
		settingsCategory: 'appearance',
		releases: null,
		releaseLoading: false,
		releasesError: null,
		releasePromise: null,
		updateRelease: null,
		updatePopupShown: false,
		busyTag: null,
		installStatus: null,
		popupRelease: null,
		updatedLogOpen: false,
	};

	/* ------------------------------------------------------------------ */
	/* Helpers                                                             */
	/* ------------------------------------------------------------------ */

	function toId(text) {
		return String(text == null ? '' : text).toLowerCase().replace(/[^a-z0-9]+/g, '');
	}

	function esc(text) {
		return String(text == null ? '' : text)
			.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
	}

	function nativeInfo() {
		return window.__PSNATIVE__ || {};
	}

	function isExtension() {
		return !!nativeInfo().extension;
	}

	function invoke(cmd, args) {
		try {
			var internals = window.__TAURI_INTERNALS__;
			if (internals && internals.invoke) {
				return internals.invoke(cmd, args || {}).catch(function () {});
			}
		} catch (e) {}
		return Promise.resolve();
	}

	function prefs() {
		return (window.PS && window.PS.prefs) ? window.PS.prefs : null;
	}

	function setPref(key, value) {
		var p = prefs();
		if (p && typeof p.set === 'function') {
			try { p.set(key, value); } catch (e) {}
		}
	}

	/* ------------------------------------------------------------------ */
	/* Native settings (saved by the Rust shell in settings.json)          */
	/* ------------------------------------------------------------------ */

	var LS_SETTINGS_KEY = 'psn_native_settings';

	function normalizeNativeSettings(raw) {
		raw = raw || {};
		var zoom = Number(raw.uiZoom);
		if (!isFinite(zoom)) zoom = 100;
		return {
			theme: raw.theme === 'light' ? 'light' : 'dark',
			autoCheckUpdates: raw.autoCheckUpdates !== false,
			dismissedVersion: raw.dismissedVersion ? String(raw.dismissedVersion) : null,
			hoverStats: raw.hoverStats !== false,
			reduceMotion: !!raw.reduceMotion,
			compactChat: !!raw.compactChat,
			uiZoom: Math.max(70, Math.min(160, Math.round(zoom))),
			startFullscreen: !!raw.startFullscreen,
			hideUserlist: !!raw.hideUserlist,
			showdexEnabled: raw.showdexEnabled !== false,
			showdexButton: raw.showdexButton !== false,
			showdexOpenAtStart: !!raw.showdexOpenAtStart,
			showdexBattleCalc: raw.showdexBattleCalc !== false,
		};
	}

	function loadNativeSettings() {
		if (state.nativeSettings) return state.nativeSettings;
		var info = nativeInfo();
		var raw = info.settings || null;
		if (!raw) {
			try {
				raw = JSON.parse(window.localStorage.getItem(LS_SETTINGS_KEY) || 'null');
			} catch (e) { raw = null; }
		}
		state.nativeSettings = normalizeNativeSettings(raw || info);
		return state.nativeSettings;
	}

	function hasNativeBridge() {
		return !!(window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke);
	}

	function invokeRaw(cmd, args) {
		if (hasNativeBridge()) {
			return Promise.resolve(window.__TAURI_INTERNALS__.invoke(cmd, args || {}));
		}
		return Promise.reject(new Error('Native bridge is not available.'));
	}

	function applyNativeSettings() {
		var s = loadNativeSettings();
		if (document.body) {
			document.body.classList.toggle('psn-reduce-motion', !!s.reduceMotion);
			document.body.classList.toggle('psn-compact-chat', !!s.compactChat);
			document.body.classList.toggle('psn-hide-userlist', !!s.hideUserlist);
			try {
				document.body.style.zoom = s.uiZoom === 100 ? '' : String(s.uiZoom / 100);
			} catch (e) {}
			refreshShowdexTab();
		}
		if (!s.hoverStats) hideHoverCard();
		updateDockBadge();
	}

	function saveNativeSettings(patch) {
		var s = loadNativeSettings();
		if (patch) {
			for (var key in patch) {
				if (Object.prototype.hasOwnProperty.call(patch, key)) s[key] = patch[key];
			}
		}
		var next = normalizeNativeSettings(s);
		state.nativeSettings = next;
		try { window.localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(next)); } catch (e) {}
		applyNativeSettings();
		var promise;
		if (hasNativeBridge()) {
			promise = invokeRaw('save_native_settings', { settings: next }).then(function (saved) {
				if (saved) {
					state.nativeSettings = normalizeNativeSettings(saved);
					applyNativeSettings();
				}
				return state.nativeSettings;
			}).catch(function () { return state.nativeSettings; });
		} else {
			promise = Promise.resolve(next);
		}
		if (root && state.open && state.tab === 'settings') refreshSettings();
		return promise;
	}

	function openUrl(url) {
		if (!url) return;
		if (hasNativeBridge()) {
			invokeRaw('open_url', { url: url }).catch(function () {
				try { window.open(url, '_blank', 'noopener'); } catch (e) {}
			});
		} else {
			try { window.open(url, '_blank', 'noopener'); } catch (e) {}
		}
	}

	function errorText(err, fallback) {
		if (typeof err === 'string' && err) return err;
		if (err && typeof err.message === 'string' && err.message) return err.message;
		if (err && typeof err === 'object') {
			var str = String(err);
			if (str && str !== '[object Object]') return str;
		}
		return fallback || 'Something went wrong.';
	}

	/* ------------------------------------------------------------------ */
	/* Updates (GitHub releases)                                           */
	/* ------------------------------------------------------------------ */

	function currentVersion() {
		var v = String(nativeInfo().version || '0.3.0').replace(/^v/i, '');
		return v || '0.0.0';
	}

	function parseSemver(tag) {
		var m = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/i.exec(String(tag || '').trim());
		if (!m) return null;
		return [Number(m[1]) || 0, Number(m[2]) || 0, Number(m[3]) || 0];
	}

	function compareSemver(a, b) {
		for (var i = 0; i < 3; i++) {
			var d = (a[i] || 0) - (b[i] || 0);
			if (d) return d > 0 ? 1 : -1;
		}
		return 0;
	}

	function isNewerTag(tag, current) {
		var a = parseSemver(tag);
		var b = parseSemver(current);
		if (!a || !b) return false;
		return compareSemver(a, b) > 0;
	}

	function findUpdateRelease(releases, current) {
		current = current || currentVersion();
		var best = null;
		for (var i = 0; i < releases.length; i++) {
			var r = releases[i];
			if (!r || r.draft || r.prerelease) continue;
			if (!isNewerTag(r.tag, current)) continue;
			if (!best || compareSemver(parseSemver(r.tag), parseSemver(best.tag)) > 0) best = r;
		}
		return best;
	}

	function fetchReleasesFallback() {
		return window.fetch('https://api.github.com/repos/doomAWL2/PokemonShowdownNative/releases?per_page=30', {
			headers: { Accept: 'application/vnd.github+json' },
		}).then(function (res) {
			if (!res.ok) throw new Error('GitHub returned ' + res.status + '.');
			return res.json();
		}).then(function (raw) {
			return raw.map(function (r) {
				return {
					tag: r.tag_name,
					name: r.name || r.tag_name,
					body: r.body || '',
					publishedAt: r.published_at || '',
					htmlUrl: r.html_url || '',
					prerelease: !!r.prerelease,
					draft: !!r.draft,
					assets: (r.assets || []).map(function (a) {
						return { name: a.name, url: a.browser_download_url, size: a.size || 0 };
					}),
				};
			});
		});
	}

	function getReleases(force) {
		if (state.releases && !force) return Promise.resolve(state.releases);
		if (state.releaseLoading && state.releasePromise) return state.releasePromise;
		state.releaseLoading = true;
		state.releasesError = null;
		if (root) renderUpdates();
		var request = hasNativeBridge() ? invokeRaw('check_updates') : fetchReleasesFallback();
		state.releasePromise = request.then(function (list) {
			state.releases = Array.isArray(list) ? list : [];
			state.releaseLoading = false;
			state.releasePromise = null;
			state.releasesError = null;
			state.updateRelease = findUpdateRelease(state.releases);
			if (root) renderUpdates();
			updateDockBadge();
			return state.releases;
		}).catch(function (err) {
			state.releaseLoading = false;
			state.releasePromise = null;
			state.releasesError = errorText(err, 'Could not check for updates.');
			if (root) renderUpdates();
			throw err;
		});
		return state.releasePromise;
	}

	function plainText(md) {
		return String(md == null ? '' : md)
			.replace(/\r/g, '')
			.replace(/```[\s\S]*?```/g, ' ')
			.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
			.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
			.replace(/^#{1,6}\s+/gm, '')
			.replace(/[*_`]+/g, '')
			.replace(/^\s*[-*+]\s+/gm, '• ')
			.replace(/\n{3,}/g, '\n\n')
			.trim();
	}

	function excerpt(md, maxChars, maxLines) {
		var text = plainText(md);
		maxChars = maxChars || 420;
		maxLines = maxLines || 7;
		if (text.length > maxChars) text = text.slice(0, maxChars).replace(/\s+\S*$/, '') + '…';
		var lines = text.split('\n');
		if (maxLines && lines.length > maxLines) {
			text = lines.slice(0, maxLines).join('\n').replace(/\s+\S*$/, '') + '…';
		}
		return text;
	}

	function formatDate(iso) {
		if (!iso) return '';
		var d = new Date(iso);
		if (isNaN(d.getTime())) return '';
		try {
			return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
		} catch (e) {
			return d.toISOString().slice(0, 10);
		}
	}

	function releaseAsset(release, match) {
		var assets = (release && release.assets) || [];
		for (var i = 0; i < assets.length; i++) {
			if (match(assets[i])) return assets[i];
		}
		return null;
	}

	function installerAsset(release) {
		return releaseAsset(release, function (a) { return a.name === 'PokemonShowdown-Setup-x64.exe'; }) ||
			releaseAsset(release, function (a) { return /\.exe$/i.test(a.name); });
	}

	function portableAsset(release) {
		return releaseAsset(release, function (a) { return /\.zip$/i.test(a.name); });
	}

	function typeBadge(type) {
		var t = String(type || '');
		var color = TYPE_COLORS[t] || '#6b7280';
		return '<span class="psn-badge" style="--psn-badge:' + color + '">' + esc(t) + '</span>';
	}

	/* Showdown sprite files use the base species plus the forme with a hyphen:
	 * Rapidash-Galar is rapidash-galar.gif, Charizard-Mega-X is charizard-megax.gif,
	 * Charizard-Gmax is charizard-gmax.gif. Raw BattlePokedex entries have no
	 * spriteid, so build it with the same rules as Dex.species. */
	function spriteIdOf(entry) {
		if (!entry) return '';
		if (entry.spriteid) return entry.spriteid;
		var base = entry.baseSpecies || entry.name || entry.id || '';
		var baseId = toId(base);
		var id = entry.id || toId(entry.name || '');
		if (!baseId) return id;
		if (baseId === id) return baseId;
		var forme = entry.forme || '';
		if (!forme && entry.name && entry.name !== base) {
			// Name is "Base-Forme" but the entry has no forme field.
			var nameId = toId(entry.name);
			if (nameId.indexOf(baseId) === 0 && nameId.length > baseId.length) {
				forme = entry.name.slice(base.length).replace(/^[-\s]+/, '');
			}
		}
		if (!forme) return baseId;
		var spriteid = baseId + '-' + toId(forme);
		if (/totem$/.test(spriteid)) spriteid = spriteid.slice(0, -5);
		if (spriteid === 'greninja-bond') spriteid = 'greninja';
		if (spriteid === 'rockruff-dusk') spriteid = 'rockruff';
		if (/-$/.test(spriteid)) spriteid = spriteid.slice(0, -1);
		return spriteid;
	}

	function spriteUrl(entry, animated) {
		var id = spriteIdOf(entry);
		if (!id) return '';
		return SPRITE_BASE + (animated ? 'ani/' : 'gen5/') + encodeURIComponent(id) + (animated ? '.gif' : '.png');
	}

	function dexEntry(id) {
		var dex = window.BattlePokedex;
		if (!dex) return null;
		var key = toId(id);
		if (dex[key]) return withId(dex[key], key);
		// try aliases
		var aliases = window.BattleAliases;
		if (aliases && aliases[key]) return dexEntry(aliases[key]);
		var entries = getEntries();
		for (var i = 0; i < entries.length; i++) {
			if (toId(entries[i].name) === key) return entries[i];
		}
		return null;
	}

	function withId(entry, id) {
		if (!entry) return null;
		if (!entry.id) entry.id = id || toId(entry.name);
		return entry;
	}

	function getEntries() {
		if (state.entries) return state.entries;
		var dex = window.BattlePokedex || {};
		var list = [];
		for (var key in dex) {
			if (!Object.prototype.hasOwnProperty.call(dex, key)) continue;
			var entry = withId(dex[key], key);
			if (!entry || typeof entry.num !== 'number') continue;
			list.push(entry);
		}
		list.sort(function (a, b) {
			return (a.num - b.num) || String(a.name).localeCompare(String(b.name));
		});
		state.entries = list;
		return list;
	}

	function getDexSelected() {
		if (state.dexSelected) {
			var found = dexEntry(state.dexSelected);
			if (found) return found;
		}
		var first = dexEntry('pikachu') || getEntries()[0] || null;
		state.dexSelected = first ? first.id : null;
		return first;
	}

	function statColor(value) {
		if (value >= 110) return 'psn-stat-hi';
		if (value >= 80) return 'psn-stat-good';
		if (value >= 55) return 'psn-stat-mid';
		return 'psn-stat-low';
	}

	function statBarsHtml(species) {
		var stats = species.baseStats || {};
		var total = 0;
		var rows = '';
		for (var i = 0; i < STAT_LABELS.length; i++) {
			var key = STAT_LABELS[i][0];
			var label = STAT_LABELS[i][1];
			var value = Number(stats[key]) || 0;
			total += value;
			var pct = Math.max(2, Math.min(100, Math.round(value / 255 * 100)));
			rows += '<div class="psn-statrow">' +
				'<span class="psn-statlabel">' + label + '</span>' +
				'<span class="psn-statval">' + value + '</span>' +
				'<span class="psn-statbar"><span class="psn-statfill ' + statColor(value) + '" style="width:' + pct + '%"></span></span>' +
				'</div>';
		}
		return '<div class="psn-statgrid">' + rows + '</div>' +
			'<div class="psn-stat-total"><span>Base stat total</span><b>' + total + '</b></div>';
	}

	function abilityList(species, gen) {
		var out = [];
		var abilities = species.abilities || {};
		var labels = { '0': 'Ability', '1': 'Ability', H: 'Hidden ability', S: 'Special ability' };
		var genNum = Math.max(1, Math.min(9, parseInt(gen, 10) || 9));
		var textData = window.BattleAbilitiesText || {};
		for (var key in abilities) {
			if (!Object.prototype.hasOwnProperty.call(abilities, key)) continue;
			var name = abilities[key];
			if (!name) continue;
			var id = toId(name);
			var info = (window.BattleAbilities || {})[id] || {};
			var text = textData[id] || {};
			var desc = '';
			for (var gg = genNum; gg >= 1; gg--) {
				var genText = text['gen' + gg];
				if (genText && (genText.shortDesc || genText.desc)) { desc = genText.shortDesc || genText.desc; break; }
			}
			if (!desc) desc = text.shortDesc || text.desc || info.shortDesc || info.desc || '';
			out.push({
				key: key,
				label: labels[key] || (key === 'H' ? 'Hidden ability' : 'Ability'),
				name: name,
				desc: desc,
			});
		}
		return out;
	}

	function familyInfo(species) {
		var from = [];
		var into = [];
		if (species.prevo) from.push(species.prevo);
		if (species.evos && species.evos.length) {
			for (var i = 0; i < species.evos.length; i++) into.push(species.evos[i]);
		}
		var chain = [];
		var seen = {};
		function climb(entry) {
			var guard = 0;
			var cur = entry;
			while (cur && cur.prevo && guard++ < 10) {
				cur = dexEntry(cur.prevo);
			}
			return cur || entry;
		}
		function walk(entry, depth) {
			if (!entry || seen[entry.id] || depth > 6) return;
			seen[entry.id] = true;
			chain.push({ entry: entry, depth: depth });
			var evos = entry.evos || [];
			for (var i = 0; i < evos.length; i++) {
				var next = dexEntry(evos[i]);
				if (next) walk(next, depth + 1);
			}
		}
		walk(climb(species), 0);
		return { from: from, into: into, chain: chain };
	}

	function matchups(species, gen) {
		gen = gen || 9;
		var defTypes = species.types || [];
		var weak = [], resist = [], immune = [], normal = [];
		var missingTypes = [];
		var activeDefTypes = [];
		for (var md = 0; md < defTypes.length; md++) {
			if (typeExistsInGen(defTypes[md], gen)) activeDefTypes.push(defTypes[md]);
			else missingTypes.push(defTypes[md]);
		}
		for (var i = 0; i < TYPES.length; i++) {
			var atk = TYPES[i];
			if (!typeExistsInGen(atk, gen)) continue;
			var mult = 1;
			var immuneHit = false;
			for (var j = 0; j < activeDefTypes.length; j++) {
				var code = damageCode(atk, activeDefTypes[j], gen);
				if (code === 1) mult *= 2;
				else if (code === 2) mult *= 0.5;
				else if (code === 3) { immuneHit = true; break; }
			}
			if (immuneHit) immune.push({ type: atk, mult: 0 });
			else if (mult > 1) weak.push({ type: atk, mult: mult });
			else if (mult < 1) resist.push({ type: atk, mult: mult });
			else normal.push({ type: atk, mult: mult });
		}
		weak.sort(function (a, b) { return b.mult - a.mult; });
		resist.sort(function (a, b) { return a.mult - b.mult; });
		return { weak: weak, resist: resist, immune: immune, normal: normal, missingTypes: missingTypes };
	}

	function multText(mult) {
		if (mult === 0) return '0×';
		if (mult === 4) return '4×';
		if (mult === 2) return '2×';
		if (mult === 0.25) return '¼×';
		if (mult === 0.5) return '½×';
		return mult + '×';
	}

	function matchupChips(list, emptyText) {
		if (!list.length) return '<span class="psn-muted">' + esc(emptyText) + '</span>';
		var html = '';
		for (var i = 0; i < list.length; i++) {
			html += '<span class="psn-matchup">' + typeBadge(list[i].type) +
				'<b>' + multText(list[i].mult) + '</b></span>';
		}
		return html;
	}

	/* ------------------------------------------------------------------ */
	/* Pokédex data (Pokémon Database + Showdown)                          */
	/* ------------------------------------------------------------------ */

	var PDB_LS_PREFIX = 'psn_pdb_v3_';
	var PDB_LS_INDEX = 'psn_pdb_v3_index';
	var PDB_MEM = {};
	var PDB_PENDING = {};
	var PDB_MAX_ENTRIES = 60;
	var TYPE_INTRO_GEN = { Dark: 2, Steel: 2, Fairy: 6 };
	var MOVE_GROUPS = [
		{ key: 'levelup', label: 'Level up' },
		{ key: 'tm', label: 'TM / HM' },
		{ key: 'egg', label: 'Egg moves' },
		{ key: 'tutor', label: 'Tutor' },
		{ key: 'other', label: 'Other' },
	];

	function lsGet(key) {
		try {
			var raw = window.localStorage.getItem(key);
			return raw ? JSON.parse(raw) : null;
		} catch (e) { return null; }
	}

	function pdbCacheGet(key) {
		if (PDB_MEM[key]) return PDB_MEM[key];
		var value = lsGet(PDB_LS_PREFIX + key);
		if (value) PDB_MEM[key] = value;
		return value || null;
	}

	function pdbCacheSet(key, value) {
		PDB_MEM[key] = value;
		try {
			var idx = lsGet(PDB_LS_INDEX) || [];
			if (!Array.isArray(idx)) idx = [];
			idx = idx.filter(function (k) { return k !== key; });
			idx.push(key);
			while (idx.length > PDB_MAX_ENTRIES) {
				var old = idx.shift();
				delete PDB_MEM[old];
				window.localStorage.removeItem(PDB_LS_PREFIX + old);
			}
			window.localStorage.setItem(PDB_LS_PREFIX + key, JSON.stringify(value));
			window.localStorage.setItem(PDB_LS_INDEX, JSON.stringify(idx));
		} catch (e) {}
	}

	function fetchPdbHtml(url) {
		if (hasNativeBridge()) {
			return invokeRaw('pokedex_fetch', { url: url }).then(function (html) {
				if (typeof html !== 'string' || !html) throw new Error('Empty response from the Pokédex source.');
				return html;
			});
		}
		if (isExtension()) {
			return extensionFetchPdb(url);
		}
		if (typeof fetch === 'function') {
			return fetch(url).then(function (res) {
				if (!res.ok) throw new Error('HTTP ' + res.status);
				return res.text();
			});
		}
		return Promise.reject(new Error('No network connection.'));
	}

	// Browser extension: the Pokédex source does not allow cross-origin reads,
	// so the isolated bridge script (extension/bridge.js) fetches the page
	// through the background service worker and posts the text back.
	function extensionFetchPdb(url) {
		return new Promise(function (resolve, reject) {
			var id = 'psn-pdb-' + Date.now() + '-' + Math.random().toString(36).slice(2);
			var timer = null;
			function onMessage(ev) {
				var d = ev.data;
				if (ev.source !== window || !d || d.source !== 'psn-extension' || d.type !== 'pdb-fetch-result' || d.id !== id) return;
				window.removeEventListener('message', onMessage);
				clearTimeout(timer);
				if (d.ok && typeof d.text === 'string' && d.text) resolve(d.text);
				else reject(new Error(d.error || 'Empty response from the Pokédex source.'));
			}
			timer = setTimeout(function () {
				window.removeEventListener('message', onMessage);
				reject(new Error('The Pokédex source took too long to answer.'));
			}, 20000);
			window.addEventListener('message', onMessage);
			try { window.postMessage({ source: 'psn-page', type: 'pdb-fetch', id: id, url: url }, '*'); } catch (e) {
				window.removeEventListener('message', onMessage);
				clearTimeout(timer);
				reject(e);
			}
		});
	}

	function pdbFetch(key, fetcher) {
		var cached = pdbCacheGet(key);
		if (cached) return Promise.resolve(cached);
		if (PDB_PENDING[key]) return PDB_PENDING[key];
		var promise = Promise.resolve().then(fetcher).then(function (value) {
			delete PDB_PENDING[key];
			if (value) pdbCacheSet(key, value);
			return value;
		}, function (err) {
			delete PDB_PENDING[key];
			throw err;
		});
		PDB_PENDING[key] = promise;
		return promise;
	}

	function cleanText(el) {
		return el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '';
	}

	function parseSlugMap(html) {
		var doc = new DOMParser().parseFromString(html, 'text/html');
		var map = {};
		var anchors = doc.querySelectorAll('a.ent-name');
		for (var i = 0; i < anchors.length; i++) {
			var href = anchors[i].getAttribute('href') || '';
			var m = /\/pokedex\/([^\/#?]+)/.exec(href);
			var slug = m ? m[1] : '';
			if (!slug) continue;
			var nameId = toId(anchors[i].textContent);
			var slugId = toId(slug);
			if (slugId && !map[slugId]) map[slugId] = slug;
			if (nameId && !map[nameId]) map[nameId] = slug;
		}
		return map;
	}

	function loadSlugMap() {
		if (state.pdbSlugMap) return Promise.resolve(state.pdbSlugMap);
		if (state.pdbSlugPromise) return state.pdbSlugPromise;
		state.pdbSlugPromise = pdbFetch('slugmap', function () {
			return fetchPdbHtml('https://pokemondb.net/pokedex/all').then(parseSlugMap);
		}).then(function (map) {
			state.pdbSlugMap = map || {};
			return state.pdbSlugMap;
		}, function () {
			state.pdbSlugPromise = null;
			return null;
		});
		return state.pdbSlugPromise;
	}

	function pdbSlugSync(species) {
		if (!species) return '';
		var map = state.pdbSlugMap;
		if (map) {
			var hit = map[toId(species.name)] || map[species.id];
			if (hit) return hit;
		}
		return spriteIdOf(species) || species.id || toId(species.name);
	}

	function resolvePdbSlugCandidates(species) {
		return loadSlugMap().then(function (map) {
			var out = [];
			function add(s) { if (s && out.indexOf(s) < 0) out.push(s); }
			if (map) {
				add(map[toId(species.name)]);
				add(map[species.id]);
			}
			add(species.spriteid);
			add(spriteIdOf(species));
			add(species.id);
			if (species.baseSpecies) add(toId(species.baseSpecies));
			return out;
		});
	}

	function fetchPdbCandidates(species, pathFor, parser) {
		return resolvePdbSlugCandidates(species).then(function (candidates) {
			var idx = 0;
			function tryNext(lastErr) {
				if (idx >= candidates.length) return Promise.reject(lastErr || new Error('Not found on Pokémon Database.'));
				var slug = candidates[idx++];
				return fetchPdbHtml(pathFor(slug)).then(parser).catch(tryNext);
			}
			return tryNext(null);
		});
	}

	/* Sprites: Pokémon Database static images, Showdown animated sprites for
	 * every species (the Pokémon Database animated set stops at Gen 5). */

	function pdbStaticUrl(species) {
		return 'https://img.pokemondb.net/sprites/home/normal/' + encodeURIComponent(pdbSlugSync(species)) + '.png';
	}

	function pdbIconUrl(species) {
		return 'https://img.pokemondb.net/sprites/scarlet-violet/icon/' + encodeURIComponent(pdbSlugSync(species)) + '.png';
	}

	function pdbAnimUrl(species) {
		return 'https://img.pokemondb.net/sprites/black-white/anim/normal/' + encodeURIComponent(pdbSlugSync(species)) + '.gif';
	}

	function spriteChain(species, mode) {
		var id = spriteIdOf(species);
		if (!id) return [];
		var showdownAnim = SPRITE_BASE + 'ani/' + encodeURIComponent(id) + '.gif';
		var showdownStatic = SPRITE_BASE + 'gen5/' + encodeURIComponent(id) + '.png';
		var list;
		if (mode === 'icon') list = [pdbIconUrl(species), showdownStatic, showdownAnim];
		else if (mode === 'static') list = [pdbStaticUrl(species), showdownStatic, showdownAnim];
		else list = [showdownAnim, pdbAnimUrl(species), pdbStaticUrl(species), showdownStatic];
		// New formes (for example some recent Mega Evolutions) can have no sprite
		// of their own yet: show the base species sprite instead of a blank box.
		if (species.baseSpecies) {
			var base = { name: species.baseSpecies, id: toId(species.baseSpecies) };
			var baseId = spriteIdOf(base);
			if (baseId && baseId !== id) {
				var baseAnim = SPRITE_BASE + 'ani/' + encodeURIComponent(baseId) + '.gif';
				var baseStatic = SPRITE_BASE + 'gen5/' + encodeURIComponent(baseId) + '.png';
				if (mode === 'icon') list.push(pdbIconUrl(base), baseStatic, baseAnim);
				else if (mode === 'static') list.push(pdbStaticUrl(base), baseStatic, baseAnim);
				else list.push(baseAnim, pdbStaticUrl(base), baseStatic);
			}
		}
		var out = [];
		for (var i = 0; i < list.length; i++) if (list[i] && out.indexOf(list[i]) < 0) out.push(list[i]);
		return out;
	}

	function spriteImgHtml(species, mode, cls, alt, extra) {
		var chain = spriteChain(species, mode);
		if (!chain.length) return '';
		return '<img class="' + esc(cls || '') + '"' + (extra || '') + ' alt="' + esc(alt || '') + '" src="' + esc(chain[0]) + '"' +
			' data-psn-fb="' + esc(chain.slice(1).join('|')) + '">';
	}

	function handleSpriteError(ev) {
		var img = ev && ev.target;
		if (!img || !img.tagName || img.tagName !== 'IMG' || !img.getAttribute) return;
		var fb = img.getAttribute('data-psn-fb');
		if (fb === null) return;
		var list = fb ? fb.split('|') : [];
		var next = list.shift();
		img.setAttribute('data-psn-fb', list.join('|'));
		if (next) img.src = next;
		else img.style.visibility = 'hidden';
	}
	document.addEventListener('error', handleSpriteError, true);

	/* Pokémon Database info */

	function parseSpeciesPage(html) {
		var doc = new DOMParser().parseFromString(html, 'text/html');
		var info = { species: '', flavor: [], training: [] };
		var rows = doc.querySelectorAll('table.vitals-table tr');
		var map = {};
		for (var i = 0; i < rows.length; i++) {
			var th = rows[i].querySelector('th');
			var td = rows[i].querySelector('td');
			if (!th || !td) continue;
			var label = cleanText(th).replace(/:$/, '');
			var key = toId(label);
			if (!key || map[key]) continue;
			var value = cleanText(td);
			if (value) map[key] = value;
		}
		info.species = map.species || '';
		var wanted = [
			['evyield', 'EV yield'], ['catchrate', 'Catch rate'], ['basefriendship', 'Base friendship'],
			['growthrate', 'Growth rate'], ['eggcycles', 'Egg cycles'], ['gender', 'Gender'],
		];
		for (var w = 0; w < wanted.length; w++) {
			var v = map[wanted[w][0]];
			if (!v) continue;
			if (wanted[w][0] === 'catchrate') v = v.replace(/\s*\([^)]*\)\s*$/, '');
			info.training.push({ label: wanted[w][1], value: v });
		}
		var flavorTable = null;
		var marker = doc.getElementById('dex-flavor');
		var sib = marker;
		var guard = 0;
		while (sib && !flavorTable && sib.nextElementSibling && guard++ < 8) {
			sib = sib.nextElementSibling;
			if (sib.tagName === 'TABLE') flavorTable = sib;
			else if (sib.querySelector) flavorTable = sib.querySelector('table');
		}
		var flavorRows = flavorTable ? flavorTable.querySelectorAll('tr') : [];
		var seen = {};
		var entries = [];
		for (var f = 0; f < flavorRows.length; f++) {
			var game = cleanText(flavorRows[f].querySelector('th'));
			var cells = flavorRows[f].querySelectorAll('td');
			for (var c = 0; c < cells.length; c++) {
				var text = cleanText(cells[c]);
				if (!text || text.length < 10 || seen[toId(text)]) continue;
				seen[toId(text)] = true;
				entries.push({ game: game, text: text });
			}
		}
		info.flavor = entries.slice(-2).reverse();
		return info;
	}

	function loadPdbInfo(species) {
		return pdbFetch('info:' + species.id, function () {
			return fetchPdbCandidates(
				species,
				function (slug) { return 'https://pokemondb.net/pokedex/' + encodeURIComponent(slug); },
				parseSpeciesPage
			);
		});
	}

	/* Pokémon Database moves (per generation) */

	function ensureLearnsets() {
		if (window.BattleLearnsets) return Promise.resolve(window.BattleLearnsets);
		if (state.learnsetsPromise) return state.learnsetsPromise;
		state.learnsetsPromise = new Promise(function (resolve) {
			try {
				var script = document.createElement('script');
				script.src = '/data/learnsets.js';
				script.onload = function () { resolve(window.BattleLearnsets || null); };
				script.onerror = function () { resolve(null); };
				document.head.appendChild(script);
			} catch (e) { resolve(null); }
		});
		return state.learnsetsPromise;
	}

	function normalizeCategory(text) {
		var id = toId(text);
		if (id === 'physical') return 'Physical';
		if (id === 'special') return 'Special';
		if (id === 'status') return 'Status';
		return text ? String(text).trim() : '';
	}

	function classifyMoveGroup(title) {
		var id = toId(title);
		if (!id) return 'other';
		if (id.indexOf('levelup') >= 0 || id.indexOf('level') >= 0) return 'levelup';
		if (id.indexOf('tutor') >= 0) return 'tutor';
		if (id.indexOf('egg') >= 0) return 'egg';
		if (id.indexOf('machine') >= 0 || id.indexOf('tm') >= 0 || id.indexOf('hm') >= 0) return 'tm';
		if (id.indexOf('evolution') >= 0 || id.indexOf('prior') >= 0) return 'other';
		return 'other';
	}

	function pickMovesPanel(doc, gen) {
		var tabset = doc.querySelector('.tabset-moves-game');
		if (!tabset) return doc.body || doc;
		var tabs = Array.prototype.slice.call(tabset.querySelectorAll('.sv-tabs-tab'));
		var panels = tabset.querySelectorAll('.sv-tabs-panel');
		if (!tabs.length || !panels.length) return tabset;
		var prefs = {
			9: ['scarlet/violet', 'scarlet', 'violet'],
			8: ['sword/shield', 'sword', 'shield'],
			7: ['sun/moon', 'ultra sun', 'ultra moon', 'sun', 'moon'],
			6: ['x/y', 'omega ruby', 'alpha sapphire'],
			5: ['black/white', 'black', 'white'],
			4: ['diamond/pearl', 'diamond', 'pearl', 'platinum'],
			3: ['ruby/sapphire', 'ruby', 'sapphire', 'emerald'],
			2: ['gold/silver', 'gold', 'silver', 'crystal'],
			1: ['red/blue', 'yellow'],
		}[gen] || [];
		var best = null;
		var bestScore = -999;
		for (var i = 0; i < tabs.length; i++) {
			var text = cleanText(tabs[i]).toLowerCase();
			var score = 0;
			for (var p = 0; p < prefs.length; p++) {
				if (text.indexOf(prefs[p]) >= 0) { score = 20 - p; break; }
			}
			if (/legends|let's go/.test(text)) score -= 8;
			if (tabs[i].classList.contains('active')) score += 1;
			if (score > bestScore) { bestScore = score; best = tabs[i]; }
		}
		var href = best ? (best.getAttribute('href') || '') : '';
		var id = href.charAt(0) === '#' ? href.slice(1) : '';
		var panel = id ? doc.getElementById(id) : null;
		return panel || tabset.querySelector('.sv-tabs-panel.active') || panels[0] || tabset;
	}

	function makeMoveEntry(name, parsedType, parsedCategory, powerText, accText, levelText, machineText) {
		var id = toId(name);
		var mv = (window.BattleMovedex || {})[id] || {};
		var mvText = (window.BattleMovesText || {})[id] || {};
		var power = '';
		if (typeof mv.basePower === 'number' && mv.basePower > 0) power = String(mv.basePower);
		else if (/^\d+$/.test(String(powerText || ''))) power = String(powerText);
		var accuracy = '';
		if (mv.accuracy === true) accuracy = '—';
		else if (typeof mv.accuracy === 'number') accuracy = String(mv.accuracy);
		else if (/^\d+$/.test(String(accText || ''))) accuracy = String(accText);
		var level = /^\d+$/.test(String(levelText || '')) ? parseInt(levelText, 10) : null;
		return {
			id: id,
			name: mv.name || name,
			type: mv.type || parsedType || '',
			category: mv.category || normalizeCategory(parsedCategory) || '',
			power: power,
			accuracy: accuracy,
			pp: mv.pp || null,
			level: level,
			machine: machineText ? String(machineText).replace(/\s+/g, ' ').trim() : '',
			desc: mvText.shortDesc || mvText.desc || mv.shortDesc || mv.desc || '',
		};
	}

	function sortMoveGroups(groups) {
		function numOf(text) { return parseInt(String(text || '').replace(/\D/g, ''), 10) || 999; }
		groups.levelup.sort(function (a, b) {
			return (a.level == null ? 999 : a.level) - (b.level == null ? 999 : b.level) || a.name.localeCompare(b.name);
		});
		groups.tm.sort(function (a, b) {
			return numOf(a.machine) - numOf(b.machine) || a.name.localeCompare(b.name);
		});
		var rest = ['egg', 'tutor', 'other'];
		for (var i = 0; i < rest.length; i++) {
			groups[rest[i]].sort(function (a, b) { return a.name.localeCompare(b.name); });
		}
		return groups;
	}

	function parseMovesPage(html) {
		var doc = new DOMParser().parseFromString(html, 'text/html');
		var panel = pickMovesPanel(doc, state._parseGen || 9);
		var groups = { levelup: [], tm: [], egg: [], tutor: [], other: [] };
		var total = 0;
		var nodes = panel.querySelectorAll('h3, table.data-table');
		var currentTitle = '';
		for (var n = 0; n < nodes.length; n++) {
			var node = nodes[n];
			if (node.tagName === 'H3') {
				currentTitle = cleanText(node);
				continue;
			}
			var groupKey = classifyMoveGroup(currentTitle);
			if (groupKey === 'other') {
				var headerText = cleanText(node.querySelector('thead')).toLowerCase();
				if (/level|lv\./.test(headerText) && !/evolution/.test(currentTitle.toLowerCase())) groupKey = 'levelup';
			}
			var headers = [];
			var ths = node.querySelectorAll('thead th');
			for (var h = 0; h < ths.length; h++) headers.push(cleanText(ths[h]).toLowerCase());
			function col(names) {
				for (var ni = 0; ni < names.length; ni++) {
					for (var hi = 0; hi < headers.length; hi++) {
						if (headers[hi].indexOf(names[ni]) >= 0) return hi;
					}
				}
				return -1;
			}
			var cLv = col(['lv', 'level']);
			var cMachine = col(['machine', 'tm', 'hm']);
			var cMove = col(['move']);
			var cType = col(['type']);
			var cCat = col(['cat']);
			var cPow = col(['power']);
			var cAcc = col(['acc']);
			if (cMove < 0) cMove = (cLv >= 0 || cMachine >= 0) ? 1 : -1;
			var rows = node.querySelectorAll('tbody tr');
			for (var r = 0; r < rows.length; r++) {
				var tds = rows[r].querySelectorAll('td');
				if (!tds.length) continue;
				var moveCell = tds[cMove >= 0 ? cMove : 0] || rows[r];
				var anchor = moveCell.querySelector('a.ent-name, a[href^="/move/"]');
				var name = anchor ? cleanText(anchor) : cleanText(moveCell);
				if (!name || name === '—') continue;
				var typeCell = cType >= 0 ? tds[cType] : null;
				var typeAnchor = (typeCell || rows[r]).querySelector('a.type-icon');
				var pType = typeAnchor ? cleanText(typeAnchor) : (typeCell ? cleanText(typeCell) : '');
				if (toId(pType) === 'unknown' || toId(pType) === 'typeless') pType = '';
				var catCell = cCat >= 0 ? tds[cCat] : null;
				var catImg = catCell ? catCell.querySelector('img[alt]') : null;
				var pCat = catImg ? catImg.getAttribute('alt') : (catCell ? (catCell.getAttribute('data-sort-value') || cleanText(catCell)) : '');
				var entry = makeMoveEntry(
					name, pType, pCat,
					cPow >= 0 && tds[cPow] ? cleanText(tds[cPow]) : '',
					cAcc >= 0 && tds[cAcc] ? cleanText(tds[cAcc]) : '',
					cLv >= 0 && tds[cLv] ? cleanText(tds[cLv]) : '',
					cMachine >= 0 && tds[cMachine] ? cleanText(tds[cMachine]) : ''
				);
				var list = groups[groupKey];
				var dup = false;
				for (var d = 0; d < list.length; d++) {
					if (list[d].id === entry.id) { dup = true; break; }
				}
				if (dup) continue;
				list.push(entry);
				total++;
			}
		}
		if (!total) throw new Error('No moves were found on Pokémon Database for this generation.');
		return { groups: sortMoveGroups(groups), source: 'pokemondb' };
	}

	function loadPdbMoves(species, gen) {
		return pdbFetch('moves:' + species.id + ':' + gen, function () {
			state._parseGen = gen;
			return fetchPdbCandidates(
				species,
				function (slug) { return 'https://pokemondb.net/pokedex/' + encodeURIComponent(slug) + '/moves/' + gen; },
				function (html) { return parseMovesPage(html); }
			);
		});
	}

	function loadFallbackMoves(species, gen) {
		return ensureLearnsets().then(function (learnsets) {
			var groups = { levelup: [], tm: [], egg: [], tutor: [], other: [] };
			var ls = learnsets && learnsets[species.id];
			if (!ls && species.baseSpecies) ls = learnsets[toId(species.baseSpecies)];
			if (!ls && species.changesFrom) ls = learnsets[toId(species.changesFrom)];
			if (!ls) return { groups: groups, source: 'showdown' };
			var learnset = ls.learnset || {};
			for (var moveid in learnset) {
				if (!Object.prototype.hasOwnProperty.call(learnset, moveid)) continue;
				var raw = learnset[moveid];
				var codes = Array.isArray(raw) ? raw : String(raw || '').split(',');
				for (var c = 0; c < codes.length; c++) {
					var m = /^(\d+)([A-Za-z])(.*)$/.exec(String(codes[c]).trim());
					if (!m) continue;
					var codeGen = parseInt(m[1], 10);
					if (codeGen !== gen && !(gen < 3 && codeGen === 3)) continue;
					var method = m[2].toUpperCase();
					var detail = m[3] || '';
					var bucket = method === 'L' ? 'levelup' : method === 'M' ? 'tm' : method === 'E' ? 'egg' : method === 'T' ? 'tutor' : 'other';
					var entry;
					if (bucket === 'levelup') {
						entry = makeMoveEntry(moveid, '', '', '', '', String(parseInt(detail, 10) || 1), '');
					} else if (bucket === 'tm') {
						entry = makeMoveEntry(moveid, '', '', '', '', '', 'TM' + String(detail || '').padStart(2, '0'));
					} else {
						entry = makeMoveEntry(moveid, '', '', '', '', '', '');
					}
					var exists = false;
					for (var e = 0; e < groups[bucket].length; e++) {
						if (groups[bucket][e].id === entry.id) {
							if (entry.level != null && (groups[bucket][e].level == null || entry.level < groups[bucket][e].level)) {
								groups[bucket][e].level = entry.level;
							}
							exists = true;
							break;
						}
					}
					if (!exists) groups[bucket].push(entry);
				}
			}
			return { groups: sortMoveGroups(groups), source: 'showdown' };
		});
	}

	/* Battle format / generation helpers */

	function prettifyFormatId(id) {
		var s = String(id || '').replace(/^gen\d+/i, '');
		if (!s) return 'Random Battle';
		if (/^(ou|uu|nu|pu|zu|lc|ru|ag)$/i.test(s)) return s.toUpperCase();
		s = s.replace(/randombattle/gi, 'Random Battle').replace(/nationaldex/gi, 'National Dex')
			.replace(/anythinggoes/gi, 'Anything Goes').replace(/monotype/gi, 'Monotype')
			.replace(/doubles/gi, 'Doubles').replace(/ubers/gi, 'Ubers')
			.replace(/battle/gi, ' Battle');
		if (!/\s/.test(s)) s = s.replace(/([a-z])([A-Z])/g, '$1 $2');
		return s.charAt(0).toUpperCase() + s.slice(1);
	}

	function getBattleFormatInfo() {
		var el = document.querySelector('#room- .formatselect') || document.querySelector('.formatselect');
		var raw = '';
		if (el) raw = el.value || el.getAttribute('value') || el.textContent || '';
		raw = String(raw).split('@@@')[0].trim();
		var key = toId(raw);
		var formats = window.BattleFormats || {};
		var fmt = key ? formats[key] : null;
		if (!fmt && key) {
			for (var id in formats) {
				if (!Object.prototype.hasOwnProperty.call(formats, id)) continue;
				var f = formats[id];
				if (f && f.name && (toId(f.name) === key || toId(f.name).indexOf(key) === 0)) { fmt = f; break; }
			}
		}
		var fid = fmt && fmt.id ? fmt.id : key;
		var name = fmt && fmt.name ? fmt.name : '';
		var gen = 9;
		var source = String((fmt && fmt.mod) || '') + ' ' + fid + ' ' + name;
		var gm = /gen\s*(\d+)/i.exec(source);
		if (gm) gen = parseInt(gm[1], 10);
		if (gen < 1 || gen > 9) gen = 9;
		if (!name) {
			var shortId = fid || raw;
			var pretty = '';
			if (window.BattleLog && typeof window.BattleLog.formatName === 'function') {
				try { pretty = window.BattleLog.formatName(shortId); } catch (e) {}
			}
			if (!pretty) pretty = prettifyFormatId(shortId);
			name = pretty || 'Random Battle';
		}
		var tier = '';
		var tm = /\]\s*(.+)$/.exec(name);
		if (tm) tier = tm[1].trim();
		if (!tier) {
			var low = (fid + ' ' + name).toLowerCase();
			var tm2 = /\b(ou|uu|nu|pu|zu|lc|ru)\b/.exec(low) || /(ou|uu|nu|pu|zu|lc|ru)$/.exec(fid || '');
			if (low.indexOf('ubers') >= 0) tier = 'Ubers';
			else if (low.indexOf('anything goes') >= 0 || /\bag\b/.test(low)) tier = 'Anything Goes';
			else if (tm2) tier = tm2[1].toUpperCase();
			else tier = name;
		}
		return { id: fid, name: name, gen: gen, tier: tier };
	}

	function resolvedDexGen() {
		if (state.dexGen === 'auto' || state.dexGen == null) return getBattleFormatInfo().gen;
		return parseInt(state.dexGen, 10) || 9;
	}

	function resolvedTypeGen() {
		if (state.typeGen === 'auto' || state.typeGen == null) return getBattleFormatInfo().gen;
		return parseInt(state.typeGen, 10) || 9;
	}

	function genOptionsHtml(selected, fmt) {
		var html = '<option value="auto"' + (selected === 'auto' || selected == null ? ' selected' : '') + '>Battle select · Gen ' + fmt.gen + '</option>';
		for (var g = 9; g >= 1; g--) {
			html += '<option value="' + g + '"' + (String(selected) === String(g) ? ' selected' : '') + '>Gen ' + g + '</option>';
		}
		return html;
	}

	function genSelectHtml(id, selected, fmt) {
		return '<select id="' + id + '" class="psn-select-sm" aria-label="Generation">' + genOptionsHtml(selected, fmt) + '</select>';
	}

	function typeExistsInGen(type, gen) {
		return gen >= (TYPE_INTRO_GEN[type] || 1);
	}

	function damageCode(atk, def, gen) {
		if (!typeExistsInGen(atk, gen) || !typeExistsInGen(def, gen)) return 0;
		var chart = window.BattleTypeChart || {};
		var row = chart[def] || chart[String(def).toLowerCase()];
		var code = row && row.damageTaken ? row.damageTaken[atk] : 0;
		if (gen <= 5 && def === 'Steel' && (atk === 'Dark' || atk === 'Ghost')) code = 2;
		if (gen <= 1) {
			if (atk === 'Bug' && def === 'Poison') code = 1;
			if (atk === 'Poison' && def === 'Bug') code = 1;
			if (atk === 'Ghost' && def === 'Psychic') code = 3;
		}
		return code;
	}

	function typeGenNote(gen, auto) {
		var base = auto ? 'Following the battle select (Gen ' + gen + '). ' : '';
		if (gen <= 1) return base + 'Gen 1: Dark, Steel and Fairy did not exist. Gen 1 rules are used (Bug → Poison 2×, Poison → Bug 2×, Ghost → Psychic 0×).';
		if (gen <= 5) return base + 'Gen ' + gen + ': Fairy did not exist. Steel resisted Dark and Ghost.';
		return base + 'Gen ' + gen + ': current type chart.';
	}

	/* ------------------------------------------------------------------ */
	/* Overlay shell                                                       */
	/* ------------------------------------------------------------------ */

	var root = null;

	var ICON_CAT_APPEARANCE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5 14.5 8 8 14.5 1.5 8z" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
	var ICON_CAT_AUDIO = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3.2v10.4L5 10H2z" fill="currentColor"/><path d="M11 5.4a3.6 3.6 0 0 1 0 5.2M12.8 3.8a6 6 0 0 1 0 8.4" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
	var ICON_CAT_BATTLE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 13.5 9.5 6.5M6.5 2.5l7 7M10.5 14l3.5-3.5M2 6l4-4" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="square"/></svg>';
	var ICON_CAT_CHAT = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12v8H7l-3 3v-3H2z" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
	var ICON_CAT_SHOWDEX = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.2 14.8 8 8 14.8 1.2 8z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 4.6 11.4 8 8 11.4 4.6 8z" fill="currentColor"/></svg>';
	var ICON_CAT_UPDATES = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V4M4.5 7.5 8 4l3.5 3.5M2.5 13.5h11" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
	var ICON_CAT_ABOUT = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 7.2v3.8M8 4.6v.4" stroke="currentColor" stroke-width="1.6"/></svg>';

	function ensureRoot() {
		if (root) return root;
		root = document.createElement('div');
		root.id = 'psn-overlay';
		root.className = 'psn-overlay';
		root.setAttribute('hidden', '');
		root.innerHTML =
			'<div class="psn-backdrop" data-psn-close></div>' +
			'<section class="psn-sheet" role="dialog" aria-modal="true" aria-label="Native tools">' +
				'<header class="psn-sheet-head">' +
					'<div class="psn-brand"><span class="psn-brand-mark"></span><span class="psn-brand-text">Native Tools</span></div>' +
					'<nav class="psn-tabs" role="tablist">' +
						'<button type="button" class="psn-tab" data-psn-tab="dex" role="tab">Pokédex</button>' +
						'<button type="button" class="psn-tab" data-psn-tab="types" role="tab">Type chart</button>' +
						'<button type="button" class="psn-tab" data-psn-tab="settings" role="tab">Settings</button>' +
					'</nav>' +
					'<button type="button" class="psn-close" data-psn-close aria-label="Close">×</button>' +
				'</header>' +
				'<div class="psn-body">' +
					'<div class="psn-pane" data-psn-pane="dex" role="tabpanel">' +
						'<div class="psn-dex">' +
							'<aside class="psn-dex-side">' +
								'<input id="psn-dex-search" class="psn-input" type="search" spellcheck="false" autocomplete="off" placeholder="Search name, number or type…" aria-label="Search Pokédex">' +
								'<div id="psn-dex-count" class="psn-muted psn-dex-count"></div>' +
								'<div id="psn-dex-list" class="psn-dex-list" role="listbox"></div>' +
							'</aside>' +
							'<div id="psn-dex-detail" class="psn-dex-detail"></div>' +
						'</div>' +
					'</div>' +
					'<div class="psn-pane" data-psn-pane="types" role="tabpanel">' +
						'<div class="psn-types-head">' +
							'<div><h2 class="psn-h2">Type chart</h2>' +
							'<p class="psn-muted">Attacking type (rows) against defending type (columns). Click a column header to highlight it.</p></div>' +
							'<div class="psn-legend">' +
								'<span class="psn-legend-item"><i class="psn-dot psn-dot-weak"></i>Weak 2×</span>' +
								'<span class="psn-legend-item"><i class="psn-dot psn-dot-resist"></i>Resist ½×</span>' +
								'<span class="psn-legend-item"><i class="psn-dot psn-dot-immune"></i>Immune 0×</span>' +
							'</div>' +
						'</div>' +
						'<div class="psn-types-tools"><label class="psn-gen-label"><span>Generation</span><select id="psn-type-gen" class="psn-select-sm" aria-label="Generation"></select></label></div>' +
						'<div id="psn-type-gen-note" class="psn-dex-note psn-type-gen-note"></div>' +
						'<div id="psn-type-grid-wrap" class="psn-type-grid-wrap"></div>' +
					'</div>' +
					'<div class="psn-pane" data-psn-pane="settings" role="tabpanel">' +
						'<div class="psn-settings-layout">' +
							'<nav class="psn-subnav" role="tablist" aria-label="Settings categories" aria-orientation="vertical">' +
								'<button type="button" class="psn-subnav-item" data-psn-settings-cat="appearance" role="tab">' + ICON_CAT_APPEARANCE + '<span>Appearance</span></button>' +
								'<button type="button" class="psn-subnav-item" data-psn-settings-cat="audio" role="tab">' + ICON_CAT_AUDIO + '<span>Audio</span></button>' +
								'<button type="button" class="psn-subnav-item" data-psn-settings-cat="battle" role="tab">' + ICON_CAT_BATTLE + '<span>Battle</span></button>' +
								'<button type="button" class="psn-subnav-item" data-psn-settings-cat="chat" role="tab">' + ICON_CAT_CHAT + '<span>Chat</span></button>' +
								'<button type="button" class="psn-subnav-item" data-psn-settings-cat="showdex" role="tab">' + ICON_CAT_SHOWDEX + '<span>Showdex</span></button>' +
								'<button type="button" class="psn-subnav-item" data-psn-settings-cat="updates" role="tab">' + ICON_CAT_UPDATES + '<span>Updates</span><i class="psn-subnav-dot" id="psn-subnav-update-dot" hidden></i></button>' +
								'<button type="button" class="psn-subnav-item" data-psn-settings-cat="about" role="tab">' + ICON_CAT_ABOUT + '<span>About</span></button>' +
							'</nav>' +
							'<div class="psn-settings-content">' +
								'<section class="psn-settings-cat" data-psn-settings-pane="appearance" role="tabpanel">' +
									'<div class="psn-cat-head"><h2 class="psn-h2">Appearance</h2><p class="psn-muted">Theme, scale and motion.</p></div>' +
									'<section class="psn-card">' +
										'<h3 class="psn-h3">Theme</h3>' +
										'<div class="psn-segmented" id="psn-theme-seg" role="group" aria-label="Theme">' +
											'<button type="button" data-psn-theme="dark">Dark</button>' +
											'<button type="button" data-psn-theme="light">Light</button>' +
										'</div>' +
										'<p class="psn-hint">Changes the app and the client theme together.</p>' +
									'</section>' +
									'<section class="psn-card">' +
										'<div class="psn-field">' +
											'<div class="psn-field-label"><span>UI zoom</span><output id="psn-zoom-out" class="psn-output">100%</output></div>' +
											'<input type="range" id="psn-zoom" class="psn-range" min="70" max="160" step="5" value="100" aria-label="UI zoom">' +
											'<p class="psn-hint">Scales the whole window, from 70% to 160%.</p>' +
										'</div>' +
									'</section>' +
									'<section class="psn-card">' +
										'<div class="psn-setting-row">' +
											'<div><div class="psn-setting-title">Reduce motion</div><div class="psn-setting-desc">Turn off animations and sliding effects.</div></div>' +
											'<label class="psn-switch"><input type="checkbox" data-psn-native-setting="reduceMotion" aria-label="Reduce motion"><span class="psn-switch-track"><span class="psn-switch-thumb"></span></span></label>' +
										'</div>' +
										'<div class="psn-setting-row">' +
											'<div><div class="psn-setting-title">Compact chat</div><div class="psn-setting-desc">Tighter chat lines so more messages fit on screen.</div></div>' +
											'<label class="psn-switch"><input type="checkbox" data-psn-native-setting="compactChat" aria-label="Compact chat"><span class="psn-switch-track"><span class="psn-switch-thumb"></span></span></label>' +
										'</div>' +
									'</section>' +
									'<section class="psn-card">' +
										'<div class="psn-setting-row">' +
											'<div><div class="psn-setting-title">Start in fullscreen</div><div class="psn-setting-desc">Open the app window in fullscreen every time the app starts.</div></div>' +
											'<label class="psn-switch"><input type="checkbox" data-psn-native-setting="startFullscreen" aria-label="Start in fullscreen"><span class="psn-switch-track"><span class="psn-switch-thumb"></span></span></label>' +
										'</div>' +
									'</section>' +
								'</section>' +
								'<section class="psn-settings-cat" data-psn-settings-pane="audio" role="tabpanel">' +
									'<div class="psn-cat-head"><h2 class="psn-h2">Audio</h2><p class="psn-muted">Music, sound effects and notifications.</p></div>' +
									'<section class="psn-card">' +
										'<div class="psn-setting-row">' +
											'<div><div class="psn-setting-title">Mute all sound</div><div class="psn-setting-desc">Turns off music, effects and notifications.</div></div>' +
											'<label class="psn-switch"><input type="checkbox" id="psn-mute" aria-label="Mute all sound"><span class="psn-switch-track"><span class="psn-switch-thumb"></span></span></label>' +
										'</div>' +
									'</section>' +
									'<section class="psn-card">' +
										'<div class="psn-field">' +
											'<div class="psn-field-label"><span>Music volume</span><output id="psn-music-out" class="psn-output">50%</output></div>' +
											'<input type="range" id="psn-music" class="psn-range" min="0" max="100" step="1" value="50">' +
										'</div>' +
										'<div class="psn-field">' +
											'<div class="psn-field-label"><span>Effects volume</span><output id="psn-effects-out" class="psn-output">50%</output></div>' +
											'<input type="range" id="psn-effects" class="psn-range" min="0" max="100" step="1" value="50">' +
										'</div>' +
										'<div class="psn-field">' +
											'<div class="psn-field-label"><span>Notifications volume</span><output id="psn-notif-out" class="psn-output">50%</output></div>' +
											'<input type="range" id="psn-notif" class="psn-range" min="0" max="100" step="1" value="50">' +
										'</div>' +
										'<div class="psn-actions">' +
											'<button type="button" class="psn-btn" id="psn-test-sound">Test sound</button>' +
											'<button type="button" class="psn-btn" id="psn-open-sound">Open full sound panel</button>' +
										'</div>' +
									'</section>' +
								'</section>' +
								'<section class="psn-settings-cat" data-psn-settings-pane="battle" role="tabpanel">' +
									'<div class="psn-cat-head"><h2 class="psn-h2">Battle</h2><p class="psn-muted">Battle helpers and the move and switch panel.</p></div>' +
									'<section class="psn-card">' +
										'<div class="psn-setting-row">' +
											'<div><div class="psn-setting-title">Hover stats in battle</div><div class="psn-setting-desc">Show types, abilities and base stats when you hover a Pokémon.</div></div>' +
											'<label class="psn-switch"><input type="checkbox" data-psn-native-setting="hoverStats" aria-label="Hover stats in battle"><span class="psn-switch-track"><span class="psn-switch-thumb"></span></span></label>' +
										'</div>' +
																			'</section>' +
								'</section>' +
								'<section class="psn-settings-cat" data-psn-settings-pane="chat" role="tabpanel">' +
									'<div class="psn-cat-head"><h2 class="psn-h2">Chat</h2><p class="psn-muted">Reading density and client options.</p></div>' +
									'<section class="psn-card">' +
										'<div class="psn-setting-row">' +
											'<div><div class="psn-setting-title">Compact chat</div><div class="psn-setting-desc">Tighter chat lines so more messages fit on screen.</div></div>' +
											'<label class="psn-switch"><input type="checkbox" data-psn-native-setting="compactChat" aria-label="Compact chat"><span class="psn-switch-track"><span class="psn-switch-thumb"></span></span></label>' +
										'</div>' +
										'<div class="psn-setting-row">' +
											'<div><div class="psn-setting-title">Hide user list</div><div class="psn-setting-desc">Hide the user list on the left of chat rooms to give chat more space.</div></div>' +
											'<label class="psn-switch"><input type="checkbox" data-psn-native-setting="hideUserlist" aria-label="Hide user list"><span class="psn-switch-track"><span class="psn-switch-thumb"></span></span></label>' +
										'</div>' +
									'</section>' +
									'<section class="psn-card">' +
										'<p class="psn-muted">Timestamps, join and leave messages, highlights and other chat options live in the client\'s own options window.</p>' +
										'<div class="psn-actions">' +
											'<button type="button" class="psn-btn" id="psn-open-client-options">Open client options</button>' +
										'</div>' +
									'</section>' +
								'</section>' +
								'<section class="psn-settings-cat" data-psn-settings-pane="showdex" role="tabpanel">' +
									'<div class="psn-cat-head"><h2 class="psn-h2">Showdex</h2><p class="psn-muted">Damage calculator and battle tools by Showdex, built into the app.</p></div>' +
									'<section class="psn-card">' +
										'<div class="psn-setting-row">' +
											'<div><div class="psn-setting-title">Showdex</div><div class="psn-setting-desc">Load Showdex in the desktop app. The app reloads to apply this change.</div></div>' +
											'<label class="psn-switch"><input type="checkbox" data-psn-native-setting="showdexEnabled" aria-label="Showdex"><span class="psn-switch-track"><span class="psn-switch-thumb"></span></span></label>' +
										'</div>' +
										'<div class="psn-setting-row">' +
											'<div><div class="psn-setting-title">Showdex tab</div><div class="psn-setting-desc">Show the floating Showdex tab on the right edge of the window. Alt+S works with the tab hidden too.</div></div>' +
											'<label class="psn-switch"><input type="checkbox" data-psn-native-setting="showdexButton" aria-label="Showdex tab"><span class="psn-switch-track"><span class="psn-switch-thumb"></span></span></label>' +
										'</div>' +
										'<div class="psn-setting-row">' +
											'<div><div class="psn-setting-title">Open Showdex at start</div><div class="psn-setting-desc">Open the Showdex page (Hellodex) when the app starts. When off, it opens only with the tab or Alt+S. The app reloads to apply this change.</div></div>' +
											'<label class="psn-switch"><input type="checkbox" data-psn-native-setting="showdexOpenAtStart" aria-label="Open Showdex at start"><span class="psn-switch-track"><span class="psn-switch-thumb"></span></span></label>' +
										'</div>' +
										'<div class="psn-setting-row">' +
											'<div><div class="psn-setting-title">Calculator in battles</div><div class="psn-setting-desc">Show Showdex\'s damage calculator (Calcdex) in battles. The app reloads to apply this change.</div></div>' +
											'<label class="psn-switch"><input type="checkbox" data-psn-native-setting="showdexBattleCalc" aria-label="Calculator in battles"><span class="psn-switch-track"><span class="psn-switch-thumb"></span></span></label>' +
										'</div>' +
									'</section>' +
									'<section class="psn-card">' +
										'<p class="psn-muted">Showdex has its own settings (sets, themes, presets and more) inside the Showdex page. Showdex is open source under AGPL-3.0.</p>' +
										'<div class="psn-actions">' +
											'<button type="button" class="psn-btn psn-btn-primary" id="psn-open-showdex">Open Showdex</button>' +
											'<button type="button" class="psn-btn" data-psn-url="https://github.com/doshidak/showdex">Showdex on GitHub ↗</button>' +
										'</div>' +
									'</section>' +
								'</section>' +
								'<section class="psn-settings-cat" data-psn-settings-pane="updates" role="tabpanel">' +
									'<div class="psn-cat-head psn-updates-top">' +
										'<div><h2 class="psn-h2">Updates</h2><p class="psn-muted">You are on <b class="psn-ver-current" id="psn-current-version">v0.3.0</b>.</p></div>' +
										'<div class="psn-update-status-pill" id="psn-update-status"></div>' +
									'</div>' +
									'<section class="psn-card psn-update-avail" id="psn-update-available-card" hidden></section>' +
									'<section class="psn-card">' +
										'<div class="psn-setting-row">' +
											'<div><div class="psn-setting-title">Check for updates automatically</div><div class="psn-setting-desc">Look for a newer release on GitHub when the app starts.</div></div>' +
											'<label class="psn-switch"><input type="checkbox" data-psn-native-setting="autoCheckUpdates" aria-label="Check for updates automatically"><span class="psn-switch-track"><span class="psn-switch-thumb"></span></span></label>' +
										'</div>' +
										'<div class="psn-actions">' +
											'<button type="button" class="psn-btn psn-btn-primary" id="psn-check-updates">Check for updates</button>' +
										'</div>' +
									'</section>' +
									'<div class="psn-update-status" id="psn-install-status" hidden></div>' +
									'<section class="psn-updates-history">' +
										'<h3 class="psn-h3">Version history — install any release</h3>' +
										'<p class="psn-muted psn-history-hint">Prefer an older release, or want to reinstall the current one? Pick a version below. Installing downloads the update in the background, installs it, restarts the app, and shows what changed.</p>' +
										'<div id="psn-release-list" class="psn-release-list"></div>' +
									'</section>' +
								'</section>' +
								'<section class="psn-settings-cat" data-psn-settings-pane="about" role="tabpanel">' +
									'<div class="psn-cat-head"><h2 class="psn-h2">About</h2><p class="psn-muted">App information and links.</p></div>' +
									'<section class="psn-card">' +
										'<dl class="psn-about" id="psn-about"></dl>' +
									'</section>' +
									'<section class="psn-card">' +
										'<h3 class="psn-h3">Reset settings</h3>' +
										'<p class="psn-hint">Set every app setting back to its default value and reload the app. Showdex\'s own settings are not changed.</p>' +
										'<div class="psn-actions">' +
											'<button type="button" class="psn-btn" id="psn-reset-settings">Reset all settings</button>' +
										'</div>' +
									'</section>' +
								'</section>' +
							'</div>' +
						'</div>' +
					'</div>' +
				'</div>' +
			'</section>';
		document.body.appendChild(root);

		root.addEventListener('click', function (ev) {
			var target = ev.target;
			if (!target || !target.closest) return;
			if (target.closest('[data-psn-close]')) {
				closeOverlay();
				return;
			}
			var tabBtn = target.closest('[data-psn-tab]');
			if (tabBtn) {
				setTab(tabBtn.getAttribute('data-psn-tab'));
				return;
			}
			var catBtn = target.closest('[data-psn-settings-cat]');
			if (catBtn) {
				setSettingsCategory(catBtn.getAttribute('data-psn-settings-cat'));
				return;
			}
			var moveTabBtn = target.closest('[data-psn-movetab]');
			if (moveTabBtn) {
				state.dexMoveTab = moveTabBtn.getAttribute('data-psn-movetab');
				state.dexOpenMove = null;
				updateDexMovesDom();
				return;
			}
			var moveRow = target.closest('[data-psn-move]');
			if (moveRow) {
				var moveId = moveRow.getAttribute('data-psn-move');
				state.dexOpenMove = state.dexOpenMove === moveId ? null : moveId;
				updateDexMovesDom();
				return;
			}
			var spriteToggle = target.closest('[data-psn-sprite-toggle]');
			if (spriteToggle) {
				state.dexSpriteAnimated = !state.dexSpriteAnimated;
				updateSpriteDom(getDexSelected());
				return;
			}
			var item = target.closest('[data-psn-species]');
			if (item) {
				selectSpecies(item.getAttribute('data-psn-species'));
				return;
			}
			var themebtn = target.closest('[data-psn-theme]');
			if (themebtn) {
				setTheme(themebtn.getAttribute('data-psn-theme'));
				return;
			}
			var defBtn = target.closest('[data-psn-deftype]');
			if (defBtn) {
				toggleTypeFocus(defBtn.getAttribute('data-psn-deftype'));
				return;
			}
			var installBtn = target.closest('[data-psn-install]');
			if (installBtn) {
				if (installBtn.disabled) return;
				installRelease(installBtn.getAttribute('data-psn-install'), {});
				return;
			}
			var relBtn = target.closest('[data-psn-release-action]');
			if (relBtn) {
				var relTag = relBtn.getAttribute('data-psn-release-tag');
				var rel = null;
				for (var ri = 0; ri < (state.releases || []).length; ri++) {
					if (state.releases[ri].tag === relTag) { rel = state.releases[ri]; break; }
				}
				if (rel) {
					var relAction = relBtn.getAttribute('data-psn-release-action');
					if (relAction === 'zip') {
						var zip = portableAsset(rel);
						if (zip) openUrl(zip.url);
					} else if (relAction === 'page') {
						openUrl(rel.htmlUrl);
					}
				}
				return;
			}
			var toggleBtn = target.closest('[data-psn-release-toggle]');
			if (toggleBtn) {
				var relCard = toggleBtn.closest('.psn-release-card');
				if (relCard) {
					var opened = relCard.classList.toggle('is-notes-open');
					toggleBtn.textContent = opened ? 'Show less' : 'Show more';
				}
				return;
			}
			if (target.closest('#psn-open-showdex')) {
				closeOverlay();
				openShowdex();
				return;
			}
			if (target.closest('#psn-reset-settings')) {
				if (typeof window.confirm === 'function' && !window.confirm('Reset all app settings to their default values?')) return;
				resetNativeSettings();
				return;
			}
			var urlBtn = target.closest('[data-psn-url]');
			if (urlBtn) {
				openUrl(urlBtn.getAttribute('data-psn-url'));
				return;
			}
		});

		root.addEventListener('change', function (ev) {
			var t = ev.target;
			if (!t || !t.getAttribute) return;
			if (t.id === 'psn-mute') {
				setPref('mute', !!t.checked);
				syncLiveAudio();
				refreshSettings();
				return;
			}
			if (t.id === 'psn-dex-gen') {
				var gv = t.value;
				state.dexGen = gv === 'auto' ? 'auto' : parseInt(gv, 10);
				state.dexMoveTab = 'levelup';
				state.dexOpenMove = null;
				renderDexDetail();
				return;
			}
			if (t.id === 'psn-type-gen') {
				var tv = t.value;
				state.typeGen = tv === 'auto' ? 'auto' : parseInt(tv, 10);
				renderTypeGrid();
				return;
			}
			var settingKey = t.getAttribute('data-psn-native-setting');
			if (settingKey) {
				var patch = {};
				patch[settingKey] = !!t.checked;
				if (settingKey === 'autoCheckUpdates' && t.checked && !state.releases && !state.releaseLoading) {
					getReleases(false).then(function () {
						if (root && state.open && state.tab === 'settings') renderUpdates();
					}).catch(function () {});
				}
				saveNativeSettings(patch).then(function () {
					handleNativeSettingChanged(settingKey);
				});
			}
		});

		var search = root.querySelector('#psn-dex-search');
		search.addEventListener('input', function () {
			state.dexQuery = search.value || '';
			renderDexList();
		});
		search.addEventListener('keydown', function (ev) {
			if (ev.key === 'Enter') {
				ev.preventDefault();
				var list = root.querySelector('#psn-dex-list');
				var first = list && list.querySelector('[data-psn-species]');
				if (first) selectSpecies(first.getAttribute('data-psn-species'));
			}
		});

		bindRange('#psn-music', 'musicvolume', '#psn-music-out');
		bindRange('#psn-effects', 'effectvolume', '#psn-effects-out');
		bindRange('#psn-notif', 'notifvolume', '#psn-notif-out');

		var zoomInput = root.querySelector('#psn-zoom');
		if (zoomInput) {
			zoomInput.addEventListener('input', function () {
				var v = Math.max(70, Math.min(160, Math.round(Number(zoomInput.value) || 100)));
				var out = root.querySelector('#psn-zoom-out');
				if (out) out.textContent = v + '%';
				saveNativeSettings({ uiZoom: v });
			});
		}

		var checkBtn = root.querySelector('#psn-check-updates');
		if (checkBtn) {
			checkBtn.addEventListener('click', function () {
				if (state.releaseLoading) return;
				state.installStatus = null;
				renderUpdates();
				getReleases(true).then(function () {
					if (root) renderUpdates();
				}).catch(function () {});
			});
		}

		root.querySelector('#psn-open-sound').addEventListener('click', function () {
			closeOverlay();
			if (window.PS && typeof PS.join === 'function') PS.join('volume');
		});
		var testSound = root.querySelector('#psn-test-sound');
		if (testSound) {
			testSound.addEventListener('click', function () {
				var p = prefs();
				var bs = window.BattleSound;
				if (!bs || typeof bs.playSound !== 'function') {
					flashButton(testSound, 'Sound is not ready');
					return;
				}
				if (p && p.mute) {
					flashButton(testSound, 'Sound is muted');
					return;
				}
				var vol = p && typeof p.notifvolume === 'number' ? p.notifvolume : 50;
				if (!vol) {
					flashButton(testSound, 'Notifications at 0%');
					return;
				}
				try {
					bs.playSound('audio/notification.wav', vol);
					flashButton(testSound, 'Playing test sound');
				} catch (e) {
					flashButton(testSound, 'Could not play sound');
				}
			});
		}
		root.querySelector('#psn-open-client-options').addEventListener('click', function () {
			closeOverlay();
			if (window.PS && typeof PS.join === 'function') PS.join('options');
		});
		return root;
	}

	function syncLiveAudio() {
		// Keep any music that is already playing in step with the sliders. The
		// client only sets the volume of a BGM track when it starts. v0.5.0
		// also fixes this in battle-sound.ts, but this covers the live track.
		var p = prefs();
		var bs = window.BattleSound;
		if (!p || !bs || !bs.bgm) return;
		var vol = p.mute ? 0 : Math.max(0, Math.min(100, Number(p.musicvolume) || 0)) / 100;
		for (var i = 0; i < bs.bgm.length; i++) {
			var track = bs.bgm[i];
			if (track && track.sound) {
				try { track.sound.volume = vol; } catch (e) {}
			}
		}
		if (typeof bs.setEffectVolume === 'function' && !p.mute) {
			try { bs.setEffectVolume(Number(p.effectvolume) || 0); } catch (e) {}
		}
	}

	function bindRange(selector, prefKey, outSelector) {
		var input = root.querySelector(selector);
		var out = root.querySelector(outSelector);
		input.addEventListener('input', function () {
			var value = Math.max(0, Math.min(100, Math.round(Number(input.value) || 0)));
			setPref(prefKey, value);
			if (prefKey === 'notifvolume') {
				var p = prefs();
				if (p && !p.mute && value && window.BattleSound && typeof window.BattleSound.playSound === 'function') {
					try { window.BattleSound.playSound('audio/notification.wav', value); } catch (e) {}
				}
			} else {
				syncLiveAudio();
			}
			out.textContent = value + '%';
		});
	}

	function flashButton(btn, text) {
		if (!btn) return;
		var old = btn.textContent;
		btn.textContent = text;
		btn.disabled = true;
		setTimeout(function () {
			btn.textContent = old;
			btn.disabled = false;
		}, 1200);
	}

	function setTab(tab) {
		if (tab !== 'dex' && tab !== 'types' && tab !== 'settings') tab = 'dex';
		state.tab = tab;
		ensureRoot();
		var tabs = root.querySelectorAll('[data-psn-tab]');
		for (var i = 0; i < tabs.length; i++) {
			var active = tabs[i].getAttribute('data-psn-tab') === tab;
			tabs[i].classList.toggle('is-active', active);
			tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
		}
		var panes = root.querySelectorAll('[data-psn-pane]');
		for (var j = 0; j < panes.length; j++) {
			var show = panes[j].getAttribute('data-psn-pane') === tab;
			panes[j].classList.toggle('is-active', show);
		}
		if (tab === 'dex') {
			renderDexList();
			renderDexDetail();
			warmPokedex();
		} else if (tab === 'types') {
			renderTypeGrid();
		} else {
			refreshSettings();
			setSettingsCategory(state.settingsCategory || 'appearance');
		}
	}

	function openOverlay(tab, query, category) {
		ensureRoot();
		state.open = true;
		root.removeAttribute('hidden');
		document.body.classList.add('psn-overlay-open');
		if (tab === 'settings' && typeof category === 'string' && category) {
			state.settingsCategory = category;
		}
		if (typeof query === 'string' && query.trim()) {
			var wanted = dexEntry(query);
			if (wanted) {
				state.dexSelected = wanted.id;
				state.dexQuery = '';
				root.querySelector('#psn-dex-search').value = '';
			} else {
				state.dexQuery = query;
				root.querySelector('#psn-dex-search').value = query;
			}
		}
		setTab(tab || 'dex');
		var focusTarget = root.querySelector('.psn-sheet');
		if (focusTarget && focusTarget.focus) {
			try { focusTarget.focus({ preventScroll: true }); } catch (e) {}
		}
	}

	function closeOverlay() {
		if (!state.open) return;
		state.open = false;
		document.body.classList.remove('psn-overlay-open');
		if (root) root.setAttribute('hidden', '');
		hideHoverCard();
	}

	document.addEventListener('keydown', function (ev) {
		if (ev.altKey && !ev.ctrlKey && !ev.metaKey && (ev.key === 's' || ev.key === 'S')) {
			if (showdexWanted()) {
				ev.preventDefault();
				openShowdex();
				return;
			}
		}
		if (ev.key === 'Escape') {
			if (updatedPopup && !updatedPopup.hasAttribute('hidden')) {
				closeUpdatedPopup();
				return;
			}
			if (updatePopup && !updatePopup.hasAttribute('hidden')) {
				denyUpdate();
				return;
			}
			if (state.open) closeOverlay();
			hideHoverCard();
		}
	});

	/* ------------------------------------------------------------------ */
	/* Pokédex                                                             */
	/* ------------------------------------------------------------------ */

	function renderDexList() {
		if (!root) return;
		var listEl = root.querySelector('#psn-dex-list');
		var countEl = root.querySelector('#psn-dex-count');
		if (!listEl) return;
		var entries = getEntries();
		// Negative-numbered entries are non-standard (Pokestar, glitch mons).
		var standard = entries.filter(function (e) { return e.num > 0; });
		var q = (state.dexQuery || '').trim().toLowerCase();
		var filtered;
		if (!q) {
			filtered = standard;
		} else if (/^#?\d+$/.test(q)) {
			var num = parseInt(q.replace('#', ''), 10);
			filtered = entries.filter(function (e) { return e.num === num; });
		} else {
			var compact = q.replace(/\s+/g, '');
			filtered = standard.filter(function (e) {
				if (toId(e.name).indexOf(compact) >= 0) return true;
				if (e.types && e.types.some(function (t) { return t.toLowerCase().indexOf(q) === 0; })) return true;
				return false;
			});
		}
		var limit = 150;
		var shown = filtered.slice(0, limit);
		var selected = state.dexSelected;
		if (!selected && shown.length) selected = shown[0].id;
		var html = '';
		for (var i = 0; i < shown.length; i++) {
			var e = shown[i];
			html += '<button type="button" role="option" aria-selected="' + (e.id === selected ? 'true' : 'false') + '"' +
				' class="psn-dex-item' + (e.id === selected ? ' is-active' : '') + '" data-psn-species="' + esc(e.id) + '">' +
				spriteImgHtml(e, 'icon', 'psn-dex-thumb', '', ' loading="lazy"') +
				'<span class="psn-dex-item-main"><span class="psn-dex-item-name">' + esc(e.name) + '</span>' +
				'<span class="psn-dex-item-sub">#' + String(e.num).padStart(3, '0') + '</span></span>' +
				'<span class="psn-dex-item-types">' + (e.types || []).map(typeBadge).join('') + '</span>' +
				'</button>';
		}
		if (!shown.length) {
			html = '<div class="psn-empty">No Pokémon match “' + esc(state.dexQuery) + '”.</div>';
		}
		listEl.innerHTML = html;
		if (countEl) {
			countEl.textContent = filtered.length > limit
				? 'Showing ' + limit + ' of ' + filtered.length + ' entries — keep typing to narrow the list.'
				: filtered.length + ' of ' + entries.length + ' entries';
		}
	}

	function selectSpecies(id) {
		var entry = dexEntry(id);
		if (!entry) return;
		state.dexSelected = entry.id;
		state.dexOpenMove = null;
		state.dexMoveTab = 'levelup';
		if (root) {
			var items = root.querySelectorAll('[data-psn-species]');
			for (var i = 0; i < items.length; i++) {
				var active = items[i].getAttribute('data-psn-species') === entry.id;
				items[i].classList.toggle('is-active', active);
				items[i].setAttribute('aria-selected', active ? 'true' : 'false');
			}
			renderDexDetail();
			var detail = root.querySelector('#psn-dex-detail');
			if (detail && detail.scrollTo) detail.scrollTo(0, 0);
		}
	}

	function updateSpriteDom(species) {
		if (!root || !species) return;
		var wrap = root.querySelector('.psn-sprite-wrap');
		if (!wrap) return;
		wrap.innerHTML = spriteImgHtml(species, state.dexSpriteAnimated ? 'animated' : 'static', 'psn-sprite', species.name) +
			'<button type="button" class="psn-sprite-toggle" data-psn-sprite-toggle title="Switch between animated and static sprite">' +
			(state.dexSpriteAnimated ? 'Static' : 'Animated') + '</button>';
	}

	function renderDexInfoHtml() {
		var species = getDexSelected();
		if (!species) return '';
		if (!state.dexInfo) {
			if (state.dexInfoError) {
				return '<div class="psn-dex-note">Pokémon Database info is not available right now.</div>';
			}
			return '<div class="psn-dex-skeleton"><span class="psn-spinner"></span>Loading Pokémon Database info…</div>';
		}
		var info = state.dexInfo;
		var html = '';
		if (info.species) {
			html += '<div class="psn-pdb-category"><span>Species</span><b>' + esc(info.species) + '</b></div>';
		}
		if (info.flavor && info.flavor.length) {
			html += '<div class="psn-pdb-grid">';
			for (var i = 0; i < info.flavor.length; i++) {
				var f = info.flavor[i];
				html += '<blockquote class="psn-pdb-flavor"><p>' + esc(f.text) + '</p>' +
					'<cite>Pokédex entry' + (f.game ? ' · ' + esc(f.game) : '') + '</cite></blockquote>';
			}
			html += '</div>';
		}
		if (info.training && info.training.length) {
			html += '<dl class="psn-pdb-list">';
			for (var t = 0; t < info.training.length; t++) {
				html += '<div class="psn-pdb-row"><dt>' + esc(info.training[t].label) + '</dt><dd>' + esc(info.training[t].value) + '</dd></div>';
			}
			html += '</dl>';
		}
		if (!html) return '<div class="psn-muted">No extra info on Pokémon Database for this Pokémon.</div>';
		return html;
	}

	function updateDexInfoDom() {
		if (!root) return;
		var el = root.querySelector('#psn-dex-info-body');
		if (el) el.innerHTML = renderDexInfoHtml();
	}

	function renderMoveRow(mv) {
		var open = state.dexOpenMove === mv.id;
		var lead = '';
		if (mv.level != null) lead = '<span class="psn-move-lead">Lv ' + mv.level + '</span>';
		else if (mv.machine) lead = '<span class="psn-move-lead">' + esc(mv.machine) + '</span>';
		var meta = [];
		if (mv.category) meta.push(mv.category);
		if (mv.power) meta.push('Power ' + mv.power);
		if (mv.accuracy === '—') meta.push('Acc —');
		else if (mv.accuracy) meta.push('Acc ' + mv.accuracy + '%');
		if (mv.pp) meta.push(mv.pp + ' PP');
		return '<div class="psn-move-item' + (open ? ' is-open' : '') + '">' +
			'<button type="button" class="psn-move-row" data-psn-move="' + esc(mv.id) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
				lead +
				'<span class="psn-move-name">' + esc(mv.name) + '</span>' +
				(mv.type ? typeBadge(mv.type) : '') +
				'<span class="psn-move-meta">' + esc(meta.join(' · ')) + '</span>' +
				'<span class="psn-move-caret" aria-hidden="true">' + (open ? '−' : '+') + '</span>' +
			'</button>' +
			(open ? '<div class="psn-move-desc">' + esc(mv.desc || 'No move description in Showdown data.') + '</div>' : '') +
		'</div>';
	}

	function renderDexMovesHtml() {
		if (state.dexMovesLoading && !state.dexMoves) {
			return '<div class="psn-dex-skeleton"><span class="psn-spinner"></span>Loading moves learned in Gen ' + resolvedDexGen() + '…</div>';
		}
		var data = state.dexMoves;
		var sourceNote = '';
		if (!data) {
			return '<div class="psn-dex-note">' + esc(state.dexMovesError || 'Move data is not available.') + '</div>';
		}
		if (data.source === 'showdown') {
			sourceNote = '<div class="psn-dex-note">Using Pokémon Showdown learnset data (Pokémon Database was unavailable).</div>';
		} else {
			sourceNote = '<div class="psn-dex-note psn-muted">Moves from Pokémon Database · Move details from Pokémon Showdown</div>';
		}
		var groups = data.groups || {};
		var total = 0;
		for (var gi = 0; gi < MOVE_GROUPS.length; gi++) total += (groups[MOVE_GROUPS[gi].key] || []).length;
		if (!total) {
			return '<div class="psn-empty">No moves learned in Gen ' + resolvedDexGen() + ' were found.</div>' + sourceNote;
		}
		var active = state.dexMoveTab || 'levelup';
		if (!groups[active] || !groups[active].length) {
			for (var ai = 0; ai < MOVE_GROUPS.length; ai++) {
				if (groups[MOVE_GROUPS[ai].key] && groups[MOVE_GROUPS[ai].key].length) { active = MOVE_GROUPS[ai].key; break; }
			}
		}
		var tabsHtml = MOVE_GROUPS.map(function (g) {
			var count = (groups[g.key] || []).length;
			return '<button type="button" role="tab" class="psn-move-tab' + (g.key === active ? ' is-active' : '') + '"' +
				' aria-selected="' + (g.key === active ? 'true' : 'false') + '" data-psn-movetab="' + g.key + '">' +
				esc(g.label) + '<span>' + count + '</span></button>';
		}).join('');
		var list = groups[active] || [];
		var rowsHtml = list.map(renderMoveRow).join('');
		return '<div class="psn-move-tabs" role="tablist" aria-label="Move groups">' + tabsHtml + '</div>' +
			'<div class="psn-move-list" role="tabpanel">' + rowsHtml + '</div>' + sourceNote;
	}

	function updateDexMovesDom() {
		if (!root) return;
		var el = root.querySelector('#psn-dex-moves-body');
		if (el) el.innerHTML = renderDexMovesHtml();
	}

	function hydrateDexDetail(species, gen) {
		var infoKey = species.id;
		var movesKey = species.id + ':' + gen;
		var needInfo = state.dexInfoKey !== infoKey;
		if (needInfo) {
			state.dexInfoKey = infoKey;
			state.dexInfo = null;
			state.dexInfoError = null;
		}
		var needMoves = state.dexMovesKey !== movesKey;
		if (needMoves) {
			state.dexMovesKey = movesKey;
			state.dexMoves = null;
			state.dexMovesError = null;
			state.dexMovesLoading = true;
			state.dexMoveTab = 'levelup';
			state.dexOpenMove = null;
		}
		updateDexInfoDom();
		updateDexMovesDom();
		if (needInfo) {
			loadPdbInfo(species).then(function (info) {
				if (state.dexInfoKey !== infoKey) return;
				state.dexInfo = info;
				updateDexInfoDom();
			}).catch(function (err) {
				if (state.dexInfoKey !== infoKey) return;
				try { console.warn('[PSN] Pokémon Database info unavailable:', errorText(err, '')); } catch (e) {}
				state.dexInfoError = errorText(err, 'Pokémon Database info unavailable.');
				updateDexInfoDom();
			});
		}
		if (needMoves) {
			loadPdbMoves(species, gen).then(function (data) {
				if (state.dexMovesKey !== movesKey) return;
				state.dexMovesLoading = false;
				state.dexMoves = data;
				updateDexMovesDom();
			}).catch(function (err) {
				try { console.warn('[PSN] Pokémon Database moves unavailable:', errorText(err, '')); } catch (e) {}
				loadFallbackMoves(species, gen).then(function (data) {
					if (state.dexMovesKey !== movesKey) return;
					state.dexMovesLoading = false;
					state.dexMoves = data;
					state.dexMovesError = errorText(err, '');
					updateDexMovesDom();
				}).catch(function () {
					if (state.dexMovesKey !== movesKey) return;
					state.dexMovesLoading = false;
					state.dexMoves = { groups: { levelup: [], tm: [], egg: [], tutor: [], other: [] }, source: 'showdown' };
					state.dexMovesError = errorText(err, '');
					updateDexMovesDom();
				});
			});
		}
	}

	function warmPokedex() {
		if (state.pdbSlugMap || state.pdbSlugWarming) return;
		state.pdbSlugWarming = true;
		loadSlugMap().then(function (map) {
			if (!map) return;
			if (root && state.open && state.tab === 'dex') {
				renderDexList();
				renderDexDetail();
			}
		});
	}

	function renderDexDetail() {
		if (!root) return;
		var detail = root.querySelector('#psn-dex-detail');
		if (!detail) return;
		var species = getDexSelected();
		if (!species) {
			detail.innerHTML = '<div class="psn-empty">Pokédex data is not loaded.</div>';
			return;
		}
		var fmt = getBattleFormatInfo();
		var gen = resolvedDexGen();
		var num = String(species.num).padStart(3, '0');
		var abilities = abilityList(species, gen);
		var match = matchups(species, gen);
		var family = familyInfo(species);
		var types = species.types || [];
		var otherForms = species.otherFormes || [];
		var tierData = (window.BattleFormatsData || {})[toId(species.name)] || {};
		var tierVal = tierData.tier || species.tier || '';
		var isUberFormat = /uber|anything goes/i.test(fmt.name || '') || /uber|anything goes/i.test(fmt.tier || '') || /\bag\b/i.test(fmt.id || '');

		var abilityHtml = '';
		if (gen <= 1) {
			abilityHtml = '<span class="psn-muted">Abilities did not exist in Gen 1.</span>';
		} else if (abilities.length) {
			abilityHtml = abilities.map(function (a) {
				return '<div class="psn-ability">' +
					'<div class="psn-ability-head"><b>' + esc(a.name) + '</b><span class="psn-tag">' + esc(a.label) + '</span></div>' +
					(a.desc ? '<div class="psn-ability-desc">' + esc(a.desc.replace(/\s+/g, ' ')) + '</div>' : '<div class="psn-ability-desc psn-muted">No description in Showdown data.</div>') +
					'</div>';
			}).join('');
		} else {
			abilityHtml = '<span class="psn-muted">No abilities listed.</span>';
		}

		var chainHtml = '';
		if (family.chain.length > 1) {
			chainHtml = '<section class="psn-detail-section"><h3 class="psn-h3">Evolution family</h3><div class="psn-chain">' +
				family.chain.map(function (item, idx) {
					return (idx ? '<span class="psn-chain-arrow">→</span>' : '') +
						'<button type="button" class="psn-chip-btn' + (item.entry.id === species.id ? ' is-current' : '') + '" data-psn-species="' + esc(item.entry.id) + '">' +
						esc(item.entry.name) + '</button>';
				}).join('') +
				'</div></section>';
		}

		var formsHtml = '';
		if (otherForms.length) {
			formsHtml = '<section class="psn-detail-section"><h3 class="psn-h3">Other forms</h3><div class="psn-chain">' +
				otherForms.map(function (name) {
					var e = dexEntry(name);
					if (!e) return '';
					return '<button type="button" class="psn-chip-btn' + (e.id === species.id ? ' is-current' : '') + '" data-psn-species="' + esc(e.id) + '">' +
						esc(e.name) + '</button>';
				}).join('') +
				'</div></section>';
		}

		var meta = [];
		if (tierVal) meta.push(['Tier', tierVal]);
		if (tierData.natDexTier && tierData.natDexTier !== tierVal) meta.push(['NatDex tier', tierData.natDexTier]);
		if (species.heightm) meta.push(['Height', species.heightm + ' m']);
		if (species.weightkg) meta.push(['Weight', species.weightkg + ' kg']);
		if (species.eggGroups && species.eggGroups.length) meta.push(['Egg groups', species.eggGroups.join(', ')]);
		if (species.color) meta.push(['Colour', species.color]);
		var metaHtml = meta.map(function (pair) {
			return '<div class="psn-meta"><span>' + esc(pair[0]) + '</span><b>' + esc(pair[1]) + '</b></div>';
		}).join('');

		var toolbarHtml =
			'<div class="psn-dex-toolbar">' +
				'<div class="psn-dex-toolbar-main">' +
					'<label class="psn-gen-label"><span>Generation</span>' + genSelectHtml('psn-dex-gen', state.dexGen, fmt) + '</label>' +
					'<span class="psn-format-chip" title="Format selected on the battle screen"><i class="psn-format-dot"></i>' + esc(fmt.name) + '</span>' +
					(state.dexGen === 'auto' ? '<span class="psn-tag">From battle select</span>' : '') +
				'</div>' +
				'<div class="psn-dex-toolbar-sub">' +
					'<span class="psn-tier-pill"><i>Tier</i><b>' + esc(tierVal || '—') + '</b></span>' +
					(isUberFormat ? '<span class="psn-dex-note">Ubers-like format selected' + (tierVal ? ' — base tier: ' + esc(tierVal) : '') + '.</span>' : '') +
					(String(fmt.gen) !== String(gen) ? '<span class="psn-dex-note">Showing Gen ' + gen + ' info; the battle select is Gen ' + fmt.gen + '.</span>' : '') +
				'</div>' +
			'</div>';

		var missingNote = match.missingTypes.length
			? '<div class="psn-dex-note">' + esc(match.missingTypes.join(' and ') + (match.missingTypes.length > 1 ? ' types did not exist' : ' type did not exist') + ' in Gen ' + gen + '.') + '</div>'
			: '';

		detail.innerHTML =
			toolbarHtml +
			'<div class="psn-detail-hero">' +
				'<div class="psn-sprite-wrap">' +
					spriteImgHtml(species, state.dexSpriteAnimated ? 'animated' : 'static', 'psn-sprite', species.name) +
					'<button type="button" class="psn-sprite-toggle" data-psn-sprite-toggle title="Switch between animated and static sprite">' +
						(state.dexSpriteAnimated ? 'Static' : 'Animated') + '</button>' +
				'</div>' +
				'<div class="psn-hero-info">' +
					'<div class="psn-hero-top"><h2 class="psn-hero-name">' + esc(species.name) + '</h2>' +
					'<span class="psn-hero-num">#' + num + '</span></div>' +
					'<div class="psn-hero-types">' + types.map(typeBadge).join('') + '</div>' +
					'<div class="psn-meta-grid">' + metaHtml + '</div>' +
				'</div>' +
			'</div>' +
			'<div class="psn-detail-cols">' +
				'<section class="psn-detail-section">' +
					'<h3 class="psn-h3">Base stats</h3>' + statBarsHtml(species) +
				'</section>' +
				'<section class="psn-detail-section">' +
					'<h3 class="psn-h3">Type matchups <span class="psn-source-tag">Gen ' + gen + '</span></h3>' +
					'<div class="psn-dex-note psn-muted">' + esc(typeGenNote(gen, state.dexGen === 'auto' || state.dexGen == null)) + '</div>' +
					missingNote +
					'<div class="psn-matchup-row"><span class="psn-matchup-label">Weak to</span><div class="psn-matchup-list">' + matchupChips(match.weak, 'Nothing') + '</div></div>' +
					'<div class="psn-matchup-row"><span class="psn-matchup-label">Resists</span><div class="psn-matchup-list">' + matchupChips(match.resist, 'Nothing') + '</div></div>' +
					'<div class="psn-matchup-row"><span class="psn-matchup-label">Immune to</span><div class="psn-matchup-list">' + matchupChips(match.immune, 'Nothing') + '</div></div>' +
				'</section>' +
			'</div>' +
			'<section class="psn-detail-section">' +
				'<h3 class="psn-h3">Pokémon Database info <span class="psn-source-tag">Pokémon Database</span></h3>' +
				'<div id="psn-dex-info-body" class="psn-dex-info-body"></div>' +
			'</section>' +
			'<section class="psn-detail-section">' +
				'<h3 class="psn-h3">Abilities <span class="psn-source-tag">Pokémon Showdown</span></h3>' +
				'<div class="psn-abilities">' + abilityHtml + '</div>' +
			'</section>' +
			'<section class="psn-detail-section">' +
				'<h3 class="psn-h3">Moves learned <span class="psn-source-tag">Gen ' + gen + '</span></h3>' +
				'<div id="psn-dex-moves-body" class="psn-dex-moves-body"></div>' +
			'</section>' +
			chainHtml + formsHtml;
		hydrateDexDetail(species, gen);
	}

	/* ------------------------------------------------------------------ */
	/* Type chart                                                          */
	/* ------------------------------------------------------------------ */

	function renderTypeGrid() {
		if (!root) return;
		var wrap = root.querySelector('#psn-type-grid-wrap');
		if (!wrap) return;
		var fmt = getBattleFormatInfo();
		var gen = resolvedTypeGen();
		var auto = state.typeGen === 'auto' || state.typeGen == null;
		var sel = root.querySelector('#psn-type-gen');
		if (sel) {
			sel.innerHTML = genOptionsHtml(state.typeGen, fmt);
			sel.value = auto ? 'auto' : String(gen);
		}
		var note = root.querySelector('#psn-type-gen-note');
		if (note) note.textContent = typeGenNote(gen, auto);
		var html = '<table class="psn-type-table"><thead><tr>' +
			'<th class="psn-type-corner" scope="col"><span>ATK</span><span>DEF</span></th>';
		for (var d = 0; d < TYPES.length; d++) {
			var def = TYPES[d];
			var defExists = typeExistsInGen(def, gen);
			html += '<th scope="col" class="psn-type-colhead' + (state.typeFocus === def ? ' is-focus' : '') + (defExists ? '' : ' is-missing') + '">' +
				'<button type="button" data-psn-deftype="' + def + '" style="--psn-badge:' + (TYPE_COLORS[def] || '#666') + '"' +
				(defExists ? '' : ' disabled title="Not in Gen ' + gen + '"') + '>' + def + '</button></th>';
		}
		html += '</tr></thead><tbody>';
		for (var a = 0; a < TYPES.length; a++) {
			var atk = TYPES[a];
			var atkExists = typeExistsInGen(atk, gen);
			html += '<tr><th scope="row" class="psn-type-rowhead' + (atkExists ? '' : ' is-missing') + '"><span style="--psn-badge:' + (TYPE_COLORS[atk] || '#666') + '">' + atk + '</span></th>';
			for (var b = 0; b < TYPES.length; b++) {
				var defender = TYPES[b];
				var defOk = typeExistsInGen(defender, gen);
				var cls = 'psn-type-cell';
				var label = '';
				if (!atkExists || !defOk) {
					cls += ' is-missing';
					label = '·';
				} else {
					var code = damageCode(atk, defender, gen);
					if (code === 1) { cls += ' psn-cell-weak'; label = '2×'; }
					else if (code === 2) { cls += ' psn-cell-resist'; label = '½×'; }
					else if (code === 3) { cls += ' psn-cell-immune'; label = '0×'; }
				}
				if (state.typeFocus === defender) cls += ' is-focus';
				html += '<td class="' + cls + '" data-psn-def="' + defender + '">' + label + '</td>';
			}
			html += '</tr>';
		}
		html += '</tbody></table>';
		wrap.innerHTML = html;
	}

	function toggleTypeFocus(type) {
		state.typeFocus = state.typeFocus === type ? null : type;
		renderTypeGrid();
	}

	/* ------------------------------------------------------------------ */
	/* Settings                                                            */
	/* ------------------------------------------------------------------ */

	var SETTINGS_CATS = ['appearance', 'audio', 'battle', 'chat', 'showdex', 'updates', 'about'];

	function setSettingsCategory(cat) {
		if (SETTINGS_CATS.indexOf(cat) < 0) cat = 'appearance';
		if (isExtension() && (cat === 'updates' || cat === 'showdex')) cat = 'about';
		state.settingsCategory = cat;
		if (!root) return;
		var items = root.querySelectorAll('[data-psn-settings-cat]');
		for (var i = 0; i < items.length; i++) {
			var active = items[i].getAttribute('data-psn-settings-cat') === cat;
			items[i].classList.toggle('is-active', active);
			items[i].setAttribute('aria-selected', active ? 'true' : 'false');
			items[i].tabIndex = active ? 0 : -1;
		}
		var panes = root.querySelectorAll('[data-psn-settings-pane]');
		for (var j = 0; j < panes.length; j++) {
			panes[j].classList.toggle('is-active', panes[j].getAttribute('data-psn-settings-pane') === cat);
		}
		if (cat === 'updates') {
			renderUpdates();
			if (!state.releases && !state.releaseLoading) {
				getReleases(false).then(function () {
					if (root) renderUpdates();
				}).catch(function () {});
			}
		} else if (cat === 'battle') {
			refreshSettings();
		}
	}

	function syncSwitchInputs(selector, value) {
		if (!root) return;
		var els = root.querySelectorAll(selector);
		for (var i = 0; i < els.length; i++) els[i].checked = !!value;
	}

	function refreshSettings() {
		if (!root) return;
		var p = prefs();
		var s = loadNativeSettings();
		var theme = (p && p.theme === 'light') ? 'light' : 'dark';
		var themeBtns = root.querySelectorAll('[data-psn-theme]');
		for (var i = 0; i < themeBtns.length; i++) {
			themeBtns[i].classList.toggle('is-active', themeBtns[i].getAttribute('data-psn-theme') === theme);
		}

		syncSwitchInputs('[data-psn-native-setting="reduceMotion"]', s.reduceMotion);
		syncSwitchInputs('[data-psn-native-setting="compactChat"]', s.compactChat);
		syncSwitchInputs('[data-psn-native-setting="hoverStats"]', s.hoverStats);
		syncSwitchInputs('[data-psn-native-setting="autoCheckUpdates"]', s.autoCheckUpdates);
		syncSwitchInputs('[data-psn-native-setting="startFullscreen"]', s.startFullscreen);
		syncSwitchInputs('[data-psn-native-setting="hideUserlist"]', s.hideUserlist);
		syncSwitchInputs('[data-psn-native-setting="showdexEnabled"]', s.showdexEnabled);
		syncSwitchInputs('[data-psn-native-setting="showdexButton"]', s.showdexButton);
		syncSwitchInputs('[data-psn-native-setting="showdexOpenAtStart"]', s.showdexOpenAtStart);
		syncSwitchInputs('[data-psn-native-setting="showdexBattleCalc"]', s.showdexBattleCalc);

		var zoom = root.querySelector('#psn-zoom');
		var zoomOut = root.querySelector('#psn-zoom-out');
		if (zoom) zoom.value = String(s.uiZoom);
		if (zoomOut) zoomOut.textContent = s.uiZoom + '%';

		var mute = root.querySelector('#psn-mute');
		if (mute) mute.checked = !!(p && p.mute);
		var mv = p && typeof p.musicvolume === 'number' ? p.musicvolume : 50;
		var ev = p && typeof p.effectvolume === 'number' ? p.effectvolume : 50;
		var nv = p && typeof p.notifvolume === 'number' ? p.notifvolume : 50;
		var setRange = function (sel, outSel, val) {
			var input = root.querySelector(sel);
			var out = root.querySelector(outSel);
			if (input) {
				input.value = String(val);
				input.disabled = !!(p && p.mute);
			}
			if (out) out.textContent = val + '%';
		};
		setRange('#psn-music', '#psn-music-out', mv);
		setRange('#psn-effects', '#psn-effects-out', ev);
		setRange('#psn-notif', '#psn-notif-out', nv);

		var about = root.querySelector('#psn-about');
		if (about) {
			var info = nativeInfo();
			var rows = [
				['Version', 'v' + currentVersion()],
				['Mode', info.extension ? 'Browser extension (settings saved in this browser)' : info.portable ? 'Portable (settings saved next to the exe)' : 'Installed (settings in AppData)'],
				['Platform', info.platform || 'web'],
				['Licence', 'AGPL-3.0'],
				['Source code', 'Open repository', 'url', 'https://github.com/doomAWL2/PokemonShowdownNative'],
				['Changelog', 'Open change log', 'url', 'https://github.com/doomAWL2/PokemonShowdownNative/blob/main/CHANGELOG.md'],
			];
			about.innerHTML = rows.map(function (r) {
				var val = r[2] === 'url'
					? '<button type="button" class="psn-link-btn" data-psn-url="' + esc(r[3]) + '">' + esc(r[1]) + ' ↗</button>'
					: esc(r[1]);
				return '<div class="psn-about-row"><dt>' + esc(r[0]) + '</dt><dd>' + val + '</dd></div>';
			}).join('');
		}
		if (state.tab === 'settings') renderUpdates();
	}

	function setTheme(theme) {
		if (theme !== 'dark' && theme !== 'light') return;
		setPref('theme', theme);
		invoke('set_theme', { theme: theme });
		saveNativeSettings({ theme: theme });
		refreshSettings();
	}

	/* ------------------------------------------------------------------ */
	/* Update popup and release list                                       */
	/* ------------------------------------------------------------------ */

	function setStatus(el, text, kind) {
		if (!el) return;
		if (!text) {
			el.hidden = true;
			el.textContent = '';
			return;
		}
		el.hidden = false;
		el.className = 'psn-update-status' + (kind ? ' is-' + kind : '');
		el.textContent = text;
	}

	function formatSize(bytes) {
		var n = Number(bytes) || 0;
		if (n <= 0) return '';
		if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
		if (n >= 1024) return Math.round(n / 1024) + ' KB';
		return n + ' B';
	}

	var updateBar = null;

	function ensureUpdateBar() {
		if (updateBar) return updateBar;
		updateBar = document.createElement('div');
		updateBar.id = 'psn-update-bar';
		updateBar.className = 'psn-update-bar';
		updateBar.setAttribute('role', 'status');
		updateBar.setAttribute('aria-live', 'polite');
		updateBar.setAttribute('hidden', '');
		updateBar.innerHTML =
			'<div class="psn-update-bar-head">' +
				'<span class="psn-update-bar-title" id="psn-update-bar-title">Updating</span>' +
				'<span class="psn-update-bar-text" id="psn-update-bar-text"></span>' +
				'<button type="button" class="psn-update-bar-close" id="psn-update-bar-close" aria-label="Close" hidden>×</button>' +
			'</div>' +
			'<div class="psn-update-bar-track"><div class="psn-update-bar-fill" id="psn-update-bar-fill"></div></div>';
		document.body.appendChild(updateBar);
		var close = updateBar.querySelector('#psn-update-bar-close');
		close.addEventListener('click', function () {
			hideUpdateBar();
		});
		return updateBar;
	}

	function hideUpdateBar() {
		if (!updateBar) return;
		updateBar.setAttribute('hidden', '');
		updateBar.classList.remove('is-error', 'is-indeterminate');
	}

	function updateUpdateBar(progress) {
		progress = progress || {};
		var phase = String(progress.phase || 'idle');
		var bar = ensureUpdateBar();
		if (phase === 'idle') {
			hideUpdateBar();
			return;
		}
		var tag = progress.tag || state.busyTag || '';
		var titleEl = bar.querySelector('#psn-update-bar-title');
		var textEl = bar.querySelector('#psn-update-bar-text');
		var fill = bar.querySelector('#psn-update-bar-fill');
		var close = bar.querySelector('#psn-update-bar-close');
		var downloaded = Number(progress.downloaded) || 0;
		var total = Number(progress.total) || 0;
		bar.removeAttribute('hidden');
		bar.classList.toggle('is-error', phase === 'error');
		close.hidden = phase !== 'error';
		if (phase === 'error') {
			titleEl.textContent = 'Update failed';
			textEl.textContent = progress.message || 'Could not install the update.';
			bar.classList.remove('is-indeterminate');
			fill.style.width = '100%';
			return;
		}
		titleEl.textContent = tag ? ('Updating to ' + tag) : 'Updating';
		if (phase === 'installing') {
			bar.classList.remove('is-indeterminate');
			fill.style.width = '100%';
			textEl.textContent = progress.message || 'Installing update… The app will close and reopen.';
			return;
		}
		if (total > 0) {
			var pct = Math.max(0, Math.min(100, Math.round(downloaded / total * 100)));
			bar.classList.remove('is-indeterminate');
			fill.style.width = pct + '%';
			textEl.textContent = 'Downloading update… ' + pct + '%' +
				(downloaded > 0 ? ' (' + formatSize(downloaded) + ' of ' + formatSize(total) + ')' : '');
		} else {
			bar.classList.add('is-indeterminate');
			fill.style.width = '';
			textEl.textContent = 'Downloading update…' + (downloaded > 0 ? ' ' + formatSize(downloaded) : '');
		}
	}

	function installRelease(tag, opts) {
		opts = opts || {};
		if (!tag || state.busyTag) return Promise.resolve();
		var statusEl = opts.statusEl || (root && root.querySelector('#psn-install-status'));
		if (!hasNativeBridge()) {
			setStatus(statusEl, 'Installing is only available in the desktop app.', 'error');
			return Promise.resolve();
		}
		state.busyTag = tag;
		state.installStatus = { text: 'Starting the update…', kind: 'busy' };
		if (opts.acceptBtn) {
			opts.acceptBtn.disabled = true;
			opts.acceptBtn.textContent = 'Updating…';
		}
		if (opts.hidePopup) hideUpdatePopup();
		setStatus(statusEl, state.installStatus.text, 'busy');
		if (root) renderUpdates();
		updateDockBadge();
		updateUpdateBar({ phase: 'downloading', tag: tag, downloaded: 0, total: 0 });

		var pollStopped = false;
		var poll = setInterval(function () {
			if (pollStopped) return;
			invokeRaw('update_status').then(function (progress) {
				if (pollStopped || !progress) return;
				if (progress.tag && progress.tag !== tag) return;
				if (progress.phase === 'idle') return;
				updateUpdateBar(progress);
			}).catch(function () {});
		}, 250);

		function stopPoll() {
			pollStopped = true;
			clearInterval(poll);
		}

		function fail(text) {
			stopPoll();
			state.busyTag = null;
			state.installStatus = { text: text, kind: 'error' };
			setStatus(statusEl, text, 'error');
			if (opts.acceptBtn) {
				opts.acceptBtn.disabled = false;
				opts.acceptBtn.textContent = 'Update now';
			}
			if (root) renderUpdates();
			updateDockBadge();
			updateUpdateBar({ phase: 'error', tag: tag, message: text });
		}

		return invokeRaw('install_release', { tag: tag }).then(function (msg) {
			var text = (typeof msg === 'string' && msg) ? msg : ('Installing ' + tag + '. The app will close and reopen.');
			state.installStatus = { text: text, kind: 'busy' };
			setStatus(statusEl, text, 'busy');
			if (root) renderUpdates();
			invokeRaw('update_status').then(function (progress) {
				if (!pollStopped && progress && progress.phase !== 'error') updateUpdateBar(progress);
			}).catch(function () {});
			// On Windows the app exits when the installer starts. If it is still
			// open after a while, reset the controls so the user can try again.
			setTimeout(function () {
				if (pollStopped) return;
				stopPoll();
				state.busyTag = null;
				state.installStatus = { text: text, kind: 'ok' };
				hideUpdateBar();
				if (root) renderUpdates();
				updateDockBadge();
			}, 12000);
		}).catch(function (err) {
			fail(errorText(err, 'Could not install the update.'));
		});
	}

	function renderReleaseCard(r, cur) {
		var relVer = parseSemver(r.tag) || [0, 0, 0];
		var curVer = parseSemver(cur) || [0, 0, 0];
		var isCurrent = compareSemver(relVer, curVer) === 0;
		var exe = installerAsset(r);
		var zip = portableAsset(r);
		var busy = state.busyTag === r.tag;
		var disabled = !!state.busyTag;
		var full = plainText(r.body);
		var notes = full
			? '<div class="psn-release-notes-wrap"><div class="psn-release-notes">' + esc(full) + '</div>' +
				(full.length > 320 ? '<button type="button" class="psn-release-more" data-psn-release-toggle>Show more</button>' : '') + '</div>'
			: '';
		var actions = '';
		if (exe) {
			actions += '<button type="button" class="psn-btn' + (isCurrent ? '' : ' psn-btn-primary') + '" data-psn-install="' + esc(r.tag) + '"' + (disabled ? ' disabled' : '') + '>' +
				(busy ? '<span class="psn-spinner"></span>Updating…' : (isCurrent ? 'Reinstall current version' : 'Install this version')) + '</button>';
		}
		if (zip) {
			actions += '<button type="button" class="psn-btn" data-psn-release-action="zip" data-psn-release-tag="' + esc(r.tag) + '">Portable zip</button>';
		}
		if (r.htmlUrl) {
			actions += '<button type="button" class="psn-btn" data-psn-release-action="page" data-psn-release-tag="' + esc(r.tag) + '">Release page</button>';
		}
		return '<article class="psn-release-card' + (isCurrent ? ' is-current' : '') + '">' +
			'<div class="psn-release-head">' +
				'<div class="psn-release-title"><b class="psn-release-tag">' + esc(r.tag) + '</b>' +
				(isCurrent ? '<span class="psn-release-current">Current version</span>' : '') +
				(r.prerelease ? '<span class="psn-release-pre">Pre-release</span>' : '') +
				'<span class="psn-release-name">' + esc(r.name || '') + '</span></div>' +
				(formatDate(r.publishedAt) ? '<span class="psn-release-date">' + esc(formatDate(r.publishedAt)) + '</span>' : '') +
			'</div>' +
			notes +
			'<div class="psn-release-actions">' + (actions || '<span class="psn-muted">No downloadable files.</span>') + '</div>' +
		'</article>';
	}

	function updateDockBadge() {
		var has = !!state.updateRelease;
		var dot = document.getElementById('psn-dock-update-dot');
		if (dot) dot.hidden = !has;
		if (root) {
			var subDot = root.querySelector('#psn-subnav-update-dot');
			if (subDot) subDot.hidden = !has;
		}
	}

	function renderUpdates() {
		if (!root) return;
		var cur = currentVersion();
		var curEl = root.querySelector('#psn-current-version');
		if (curEl) curEl.textContent = 'v' + cur;
		var s = loadNativeSettings();
		var auto = root.querySelector('[data-psn-native-setting="autoCheckUpdates"]');
		if (auto) auto.checked = !!s.autoCheckUpdates;

		var badge = root.querySelector('#psn-update-status');
		if (badge) {
			badge.className = 'psn-update-status-pill';
			if (state.releaseLoading) {
				badge.className += ' is-loading';
				badge.innerHTML = '<span class="psn-spinner"></span>Checking…';
			} else if (state.releasesError) {
				badge.className += ' is-error';
				badge.textContent = 'Check failed';
				badge.title = state.releasesError;
			} else if (state.updateRelease) {
				badge.className += ' is-available';
				badge.textContent = state.updateRelease.tag + ' available';
			} else if (state.releases) {
				badge.className += ' is-current';
				badge.textContent = 'Up to date';
			} else {
				badge.textContent = '';
			}
		}

		var checkBtn = root.querySelector('#psn-check-updates');
		if (checkBtn) {
			checkBtn.disabled = !!state.releaseLoading;
			checkBtn.innerHTML = state.releaseLoading ? '<span class="psn-spinner"></span>Checking…' : 'Check for updates';
		}

		var avail = root.querySelector('#psn-update-available-card');
		if (avail) {
			var rel = state.updateRelease;
			if (rel) {
				avail.hidden = false;
				var dismissed = s.dismissedVersion === rel.tag;
				var zip = portableAsset(rel);
				avail.innerHTML =
					'<div class="psn-update-avail-head">' +
						'<div class="psn-update-avail-badge">New</div>' +
						'<div class="psn-update-avail-title"><b>' + esc(rel.tag) + '</b>' +
						'<span>' + esc(rel.name || ('Pokémon Showdown! Native ' + rel.tag)) + '</span></div>' +
						(formatDate(rel.publishedAt) ? '<span class="psn-release-date">' + esc(formatDate(rel.publishedAt)) + '</span>' : '') +
					'</div>' +
					'<p class="psn-update-avail-desc">' + (dismissed
						? 'You chose “Not now” for this update. It is still ready when you want it.'
						: 'A newer version is available on GitHub.') + '</p>' +
					'<div class="psn-release-notes">' + esc(excerpt(rel.body, 380, 5) || 'No release notes.') + '</div>' +
					'<div class="psn-actions">' +
						'<button type="button" class="psn-btn psn-btn-primary" data-psn-install="' + esc(rel.tag) + '"' + (state.busyTag ? ' disabled' : '') + '>' +
							(state.busyTag === rel.tag ? '<span class="psn-spinner"></span>Updating…' : 'Install update') + '</button>' +
						(zip ? '<button type="button" class="psn-btn" data-psn-release-action="zip" data-psn-release-tag="' + esc(rel.tag) + '">Portable zip</button>' : '') +
						(rel.htmlUrl ? '<button type="button" class="psn-btn" data-psn-release-action="page" data-psn-release-tag="' + esc(rel.tag) + '">Release page</button>' : '') +
					'</div>';
			} else {
				avail.hidden = true;
				avail.innerHTML = '';
			}
		}

		var availStatus = state.installStatus;
		var statusEl = root.querySelector('#psn-install-status');
		if (statusEl) {
			if (availStatus) setStatus(statusEl, availStatus.text, availStatus.kind);
			else if (!state.releaseLoading) setStatus(statusEl, '', '');
		}

		var listEl = root.querySelector('#psn-release-list');
		if (listEl) {
			if (state.releaseLoading && !state.releases) {
				listEl.innerHTML = '<div class="psn-release-empty"><span class="psn-spinner"></span>Loading releases…</div>';
			} else if (state.releasesError && !state.releases) {
				listEl.innerHTML = '<div class="psn-release-empty is-error">' + esc(state.releasesError) + '</div>';
			} else if (state.releases && state.releases.length) {
				var html = '';
				for (var i = 0; i < state.releases.length; i++) {
					var r = state.releases[i];
					if (!r || r.draft) continue;
					html += renderReleaseCard(r, cur);
				}
				listEl.innerHTML = html || '<div class="psn-release-empty">No releases found.</div>';
			} else if (state.releases) {
				listEl.innerHTML = '<div class="psn-release-empty">No releases found.</div>';
			} else {
				listEl.innerHTML = '<div class="psn-release-empty">Open this tab to check GitHub for releases.</div>';
			}
		}
		updateDockBadge();
	}

	var updatePopup = null;

	function ensureUpdatePopup() {
		if (updatePopup) return updatePopup;
		updatePopup = document.createElement('div');
		updatePopup.id = 'psn-update-popup';
		updatePopup.className = 'psn-update-popup';
		updatePopup.setAttribute('hidden', '');
		updatePopup.innerHTML =
			'<div class="psn-update-backdrop" data-psn-update-deny></div>' +
			'<section class="psn-update-dialog" role="dialog" aria-modal="true" aria-labelledby="psn-update-title" tabindex="-1">' +
				'<div class="psn-update-stripe"></div>' +
				'<div class="psn-update-kicker"><span class="psn-update-kicker-dot"></span>Update available</div>' +
				'<h2 class="psn-update-title" id="psn-update-title">New version</h2>' +
				'<div class="psn-update-versions" id="psn-update-versions"></div>' +
				'<div class="psn-update-notes" id="psn-update-notes"></div>' +
				'<div class="psn-update-status" id="psn-update-popup-status" hidden></div>' +
				'<div class="psn-update-actions">' +
					'<button type="button" class="psn-btn psn-btn-primary" data-psn-update-accept>Update now</button>' +
					'<button type="button" class="psn-btn" data-psn-update-deny>Not now</button>' +
					'<button type="button" class="psn-update-link" data-psn-update-details>Details</button>' +
				'</div>' +
				'<p class="psn-update-foot">You can change this later in Settings → Updates.</p>' +
			'</section>';
		document.body.appendChild(updatePopup);

		updatePopup.addEventListener('click', function (ev) {
			var t = ev.target;
			if (!t || !t.closest) return;
			if (t.closest('[data-psn-update-accept]')) {
				if (state.popupRelease) {
					installRelease(state.popupRelease.tag, {
						statusEl: updatePopup.querySelector('#psn-update-popup-status'),
						acceptBtn: updatePopup.querySelector('[data-psn-update-accept]'),
						hidePopup: true,
					});
				}
				return;
			}
			if (t.closest('[data-psn-update-deny]')) {
				denyUpdate();
				return;
			}
			if (t.closest('[data-psn-update-details]')) {
				hideUpdatePopup();
				openSettings('updates');
			}
		});
		return updatePopup;
	}

	function showUpdatePopup(release) {
		release = release || state.updateRelease;
		if (!release) return;
		var popup = ensureUpdatePopup();
		state.popupRelease = release;
		var cur = currentVersion();
		popup.querySelector('#psn-update-title').textContent = 'Pokémon Showdown! Native ' + release.tag;
		popup.querySelector('#psn-update-versions').innerHTML =
			'<span class="psn-update-ver psn-ver-old">v' + esc(cur) + '</span>' +
			'<span class="psn-update-arrow" aria-hidden="true">→</span>' +
			'<span class="psn-update-ver psn-ver-new">' + esc(release.tag) + '</span>' +
			(formatDate(release.publishedAt) ? '<span class="psn-update-date">' + esc(formatDate(release.publishedAt)) + '</span>' : '');
		popup.querySelector('#psn-update-notes').textContent = excerpt(release.body, 460, 7) || 'A new version is ready on GitHub.';
		var accept = popup.querySelector('[data-psn-update-accept]');
		accept.disabled = false;
		accept.textContent = 'Update now';
		var status = popup.querySelector('#psn-update-popup-status');
		status.hidden = true;
		status.textContent = '';
		status.className = 'psn-update-status';
		popup.removeAttribute('hidden');
		try { popup.querySelector('.psn-update-dialog').focus({ preventScroll: true }); } catch (e) {}
	}

	function hideUpdatePopup() {
		if (updatePopup) updatePopup.setAttribute('hidden', '');
		state.popupRelease = null;
	}

	function denyUpdate() {
		var rel = state.popupRelease;
		hideUpdatePopup();
		if (rel) saveNativeSettings({ dismissedVersion: rel.tag });
	}

	function maybeShowStartupUpdatePopup() {
		var info = nativeInfo();
		if (!info.native) return;
		var s = loadNativeSettings();
		if (!s.autoCheckUpdates) return;
		if (state.updatePopupShown) return;
		if (!state.updateRelease) return;
		if (s.dismissedVersion === state.updateRelease.tag) return;
		if (state.open) return;
		if (state.updatedLogOpen) return;
		state.updatePopupShown = true;
		showUpdatePopup(state.updateRelease);
	}

	function startupUpdateCheck() {
		var info = nativeInfo();
		if (!info.native) return;
		var s = loadNativeSettings();
		if (!s.autoCheckUpdates) return;
		getReleases(false).then(function () {
			maybeShowStartupUpdatePopup();
		}).catch(function () {});
	}

	function checkForUpdates(opts) {
		opts = opts || {};
		return getReleases(!!opts.force).then(function () {
			if (opts.popup) maybeShowStartupUpdatePopup();
			return state.updateRelease || null;
		});
	}

	/* ------------------------------------------------------------------ */
	/* Update log after an update restarts the app                         */
	/* ------------------------------------------------------------------ */

	var updatedPopup = null;

	function ensureUpdatedPopup() {
		if (updatedPopup) return updatedPopup;
		updatedPopup = document.createElement('div');
		updatedPopup.id = 'psn-updated-popup';
		updatedPopup.className = 'psn-update-popup';
		updatedPopup.setAttribute('hidden', '');
		updatedPopup.innerHTML =
			'<div class="psn-update-backdrop" data-psn-updated-close></div>' +
			'<section class="psn-update-dialog" role="dialog" aria-modal="true" aria-labelledby="psn-updated-title" tabindex="-1">' +
				'<div class="psn-update-stripe"></div>' +
				'<div class="psn-update-kicker"><span class="psn-update-kicker-dot"></span>Update installed</div>' +
				'<h2 class="psn-update-title" id="psn-updated-title">Updated</h2>' +
				'<div class="psn-update-versions" id="psn-updated-versions"></div>' +
				'<div class="psn-update-notes psn-updated-notes" id="psn-updated-notes"></div>' +
				'<div class="psn-update-actions">' +
					'<button type="button" class="psn-btn psn-btn-primary" data-psn-updated-close>Close</button>' +
				'</div>' +
				'<p class="psn-update-foot">This is what changed in the new version.</p>' +
			'</section>';
		document.body.appendChild(updatedPopup);
		updatedPopup.addEventListener('click', function (ev) {
			var t = ev.target;
			if (t && t.closest && t.closest('[data-psn-updated-close]')) closeUpdatedPopup();
		});
		return updatedPopup;
	}

	function showUpdatedPopup(pending) {
		if (!pending) return;
		var popup = ensureUpdatedPopup();
		var tag = pending.tag || ('v' + (pending.version || ''));
		var version = pending.version || tag.replace(/^v/i, '');
		popup.querySelector('#psn-updated-title').textContent = 'Pokémon Showdown! Native ' + tag;
		var versions = '';
		if (pending.fromVersion && pending.fromVersion !== version) {
			versions += '<span class="psn-update-ver psn-ver-old">v' + esc(pending.fromVersion) + '</span>' +
				'<span class="psn-update-arrow" aria-hidden="true">→</span>';
		}
		versions += '<span class="psn-update-ver psn-ver-new">' + esc(tag) + '</span>' +
			(formatDate(pending.publishedAt) ? '<span class="psn-update-date">' + esc(formatDate(pending.publishedAt)) + '</span>' : '');
		popup.querySelector('#psn-updated-versions').innerHTML = versions;
		popup.querySelector('#psn-updated-notes').textContent = plainText(pending.body) || 'The app was updated to the latest version.';
		popup.removeAttribute('hidden');
		state.updatedLogOpen = true;
		try { popup.querySelector('.psn-update-dialog').focus({ preventScroll: true }); } catch (e) {}
	}

	function closeUpdatedPopup() {
		if (updatedPopup) updatedPopup.setAttribute('hidden', '');
		if (!state.updatedLogOpen) return;
		state.updatedLogOpen = false;
		maybeShowStartupUpdatePopup();
	}

	function checkInstalledUpdate() {
		var info = nativeInfo();
		if (!info.native || !hasNativeBridge()) return;
		invokeRaw('pending_update').then(function (pending) {
			if (!pending || !pending.tag) return;
			var cur = parseSemver(currentVersion());
			var target = parseSemver(pending.version || pending.tag);
			if (!cur || !target || compareSemver(cur, target) !== 0) return;
			showUpdatedPopup(pending);
		}).catch(function () {});
	}

	/* ------------------------------------------------------------------ */
	/* Showdex (embedded standalone build, desktop app only)               */
	/* ------------------------------------------------------------------ */

	var showdexLoadPromise = null;
	var showdexTab = null;
	var SHOWDEX_ROOM_ID = 'hellodex';
	var SHOWDEX_RELOAD_KEY = 'psn_showdex_reload';

	function showdexAvailable() {
		var info = nativeInfo();
		return !!info.native && !isExtension();
	}

	function showdexWanted() {
		return showdexAvailable() && !!loadNativeSettings().showdexEnabled;
	}

	function waitForShowdown(timeoutMs) {
		return new Promise(function (resolve) {
			var started = Date.now();
			(function poll() {
				var ready = window.PS && window.PS.rooms && typeof window.PS.join === 'function' && window.Dex;
				if (ready) return resolve(true);
				if (Date.now() - started > (timeoutMs || 15000)) return resolve(false);
				setTimeout(poll, 150);
			})();
		});
	}

	function openShowdexIndexedDb() {
		return new Promise(function (resolve) {
			if (typeof indexedDB === 'undefined') return resolve(null);
			var listPromise = typeof indexedDB.databases === 'function'
				? indexedDB.databases().catch(function () { return []; })
				: Promise.resolve(null);
			listPromise.then(function (list) {
				if (Array.isArray(list)) {
					var has = list.some(function (db) { return db && db.name === 'showdex'; });
					if (!has) return resolve(null);
				}
				var req;
				try { req = indexedDB.open('showdex'); } catch (e) { return resolve(null); }
				req.onsuccess = function () { resolve(req.result); };
				req.onerror = function () { resolve(null); };
			});
		});
	}

	/* Showdex keeps its battle calculator switch in IndexedDB (database
	 * "showdex", store "settings", key "calcdex" -> openOnStart). This writes
	 * that value before Showdex starts and returns the previous value (or
	 * null when the database does not exist yet). */
	function setShowdexBattleCalc(enabled) {
		return openShowdexIndexedDb().then(function (db) {
			if (!db) return null;
			return new Promise(function (resolve) {
				try {
					var txn = db.transaction('settings', 'readwrite');
					var store = txn.objectStore('settings');
					var req = store.get('calcdex');
					var previous = null;
					req.onsuccess = function () {
						var record = req.result || {};
						previous = record.openOnStart || null;
						record.openOnStart = enabled ? 'always' : 'never';
						store.put(record, 'calcdex');
					};
					txn.oncomplete = function () { db.close(); resolve(previous); };
					txn.onerror = function () { db.close(); resolve(null); };
				} catch (e) {
					try { db.close(); } catch (e2) {}
					resolve(null);
				}
			});
		}).catch(function () { return null; });
	}

	function reloadForShowdex() {
		try {
			var last = Number(window.sessionStorage.getItem(SHOWDEX_RELOAD_KEY)) || 0;
			if (Date.now() - last < 8000) return;
			window.sessionStorage.setItem(SHOWDEX_RELOAD_KEY, String(Date.now()));
		} catch (e) {}
		window.setTimeout(function () { window.location.reload(); }, 80);
	}

	function loadShowdex() {
		if (!showdexWanted()) return Promise.resolve(false);
		if (showdexLoadPromise) return showdexLoadPromise;
		var settings = loadNativeSettings();
		window.__PSN_SHOWDEX_AUTOOPEN__ = !!settings.showdexOpenAtStart;
		showdexLoadPromise = waitForShowdown(15000).then(function (ready) {
			if (!ready) return false;
			return setShowdexBattleCalc(!!settings.showdexBattleCalc).then(function () {
				return new Promise(function (resolve) {
					if (window.__SHOWDEX_INIT) return resolve(true);
					var script = document.createElement('script');
					script.id = 'psn-showdex-script';
					script.src = '/showdex/main.js';
					script.async = true;
					script.onload = function () {
						resolve(true);
						reconcileShowdexBattleCalc();
					};
					script.onerror = function () {
						try { console.warn('[PSN] Showdex could not be loaded.'); } catch (e) {}
						if (showdexTab) showdexTab.setAttribute('hidden', '');
						resolve(false);
					};
					document.body.appendChild(script);
				});
			});
		});
		return showdexLoadPromise;
	}

	/* First run: if the Showdex database did not exist before Showdex started,
	 * its calculator switch has the default value. Apply the app choice once
	 * and reload a single time. */
	function reconcileShowdexBattleCalc() {
		var settings = loadNativeSettings();
		if (!settings.showdexEnabled) return;
		if (window.__PSN_SHOWDEX_CALC_RECONCILED__) return;
		window.__PSN_SHOWDEX_CALC_RECONCILED__ = true;
		var desired = !!settings.showdexBattleCalc;
		var tries = 0;
		(function attempt() {
			openShowdexIndexedDb().then(function (db) {
				if (!db) {
					if (++tries < 20) setTimeout(attempt, 300);
					return;
				}
				try {
					var txn = db.transaction('settings', 'readwrite');
					var store = txn.objectStore('settings');
					var req = store.get('calcdex');
					req.onsuccess = function () {
						var record = req.result || {};
						var want = desired ? 'always' : 'never';
						if ((record.openOnStart || 'always') !== want) {
							record.openOnStart = want;
							store.put(record, 'calcdex');
							reloadForShowdex();
						}
					};
					txn.oncomplete = function () { db.close(); };
					txn.onerror = function () { db.close(); };
				} catch (e) {
					try { db.close(); } catch (e2) {}
				}
			});
		})();
	}

	function openShowdex() {
		if (!showdexWanted()) return;
		loadShowdex().then(function (ok) {
			if (!ok || !window.PS || typeof window.PS.join !== 'function') return;
			try {
				if (window.PS.rooms && window.PS.rooms[SHOWDEX_ROOM_ID]) {
					if (typeof window.PS.focusRoom === 'function') window.PS.focusRoom(SHOWDEX_ROOM_ID);
					return;
				}
				window.PS.join(SHOWDEX_ROOM_ID, { noURL: true, autofocus: true, autoclosePopups: false });
			} catch (e) {}
		});
	}

	function ensureShowdexTab() {
		if (showdexTab) return showdexTab;
		if (!document.body) return null;
		showdexTab = document.createElement('button');
		showdexTab.id = 'psn-showdex-tab';
		showdexTab.type = 'button';
		showdexTab.className = 'psn-showdex-tab';
		showdexTab.title = 'Open Showdex (Alt+S)';
		showdexTab.setAttribute('aria-label', 'Open Showdex');
		showdexTab.innerHTML =
			'<span class="psn-showdex-tab-mark" aria-hidden="true"></span>' +
			'<span class="psn-showdex-tab-text">Showdex</span>';
		showdexTab.addEventListener('click', function (ev) {
			ev.preventDefault();
			openShowdex();
		});
		document.body.appendChild(showdexTab);
		return showdexTab;
	}

	function refreshShowdexTab() {
		if (!document.body) return;
		if (!showdexAvailable()) {
			if (showdexTab) showdexTab.setAttribute('hidden', '');
			return;
		}
		var s = loadNativeSettings();
		var tab = ensureShowdexTab();
		if (!tab) return;
		if (s.showdexEnabled && s.showdexButton) tab.removeAttribute('hidden');
		else tab.setAttribute('hidden', '');
	}

	function handleNativeSettingChanged(key) {
		if (key === 'hideUserlist') {
			document.body.classList.toggle('psn-hide-userlist', !!loadNativeSettings().hideUserlist);
			return;
		}
		if (key === 'showdexButton') {
			refreshShowdexTab();
			return;
		}
		if (key === 'showdexEnabled' || key === 'showdexOpenAtStart') {
			reloadForShowdex();
			return;
		}
		if (key === 'showdexBattleCalc') {
			setShowdexBattleCalc(!!loadNativeSettings().showdexBattleCalc).then(function () {
				reloadForShowdex();
			});
		}
	}

	function startupShowdex() {
		if (!showdexAvailable()) return;
		refreshShowdexTab();
		if (loadNativeSettings().showdexEnabled) loadShowdex();
	}

	function resetNativeSettings() {
		var current = loadNativeSettings();
		var defaults = normalizeNativeSettings({
			theme: current.theme,
			autoCheckUpdates: true,
			hoverStats: true,
			reduceMotion: false,
			compactChat: false,
			uiZoom: 100,
			startFullscreen: false,
			hideUserlist: false,
			showdexEnabled: true,
			showdexButton: true,
			showdexOpenAtStart: false,
			showdexBattleCalc: true,
		});
		state.nativeSettings = defaults;
		try { window.localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(defaults)); } catch (e) {}
		applyNativeSettings();
		if (hasNativeBridge()) {
			invokeRaw('save_native_settings', { settings: defaults }).then(function () {
				reloadForShowdex();
			}).catch(function () { reloadForShowdex(); });
		} else {
			reloadForShowdex();
		}
	}

	/* ------------------------------------------------------------------ */
	/* Header quick dock                                                   */
	/* ------------------------------------------------------------------ */

	var ICON_DEX = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2 8h4.2M9.8 8H14" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="8" r="2.1" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
	var ICON_TYPES = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.6" y="1.6" width="5.2" height="5.2" fill="currentColor"/><rect x="9.2" y="1.6" width="5.2" height="5.2" fill="currentColor" opacity=".55"/><rect x="1.6" y="9.2" width="5.2" height="5.2" fill="currentColor" opacity=".55"/><rect x="9.2" y="9.2" width="5.2" height="5.2" fill="currentColor"/></svg>';
	var ICON_SETTINGS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4.2h12M2 8h12M2 11.8h12" stroke="currentColor" stroke-width="1.4"/><circle cx="5.2" cy="4.2" r="1.7" fill="currentColor" stroke="none"/><circle cx="10.6" cy="8" r="1.7" fill="currentColor" stroke="none"/><circle cx="7" cy="11.8" r="1.7" fill="currentColor" stroke="none"/></svg>';
	var ICON_FULLSCREEN = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

	function toggleFullscreen() {
		if (hasNativeBridge()) {
			return invokeRaw('toggle_fullscreen').then(function (on) {
				syncFullscreenButton(!!on);
				return !!on;
			}).catch(function () {});
		}
		var doc = document;
		if (doc.fullscreenElement) {
			if (doc.exitFullscreen) doc.exitFullscreen().catch(function () {});
		} else if (doc.documentElement && doc.documentElement.requestFullscreen) {
			doc.documentElement.requestFullscreen().catch(function () {});
		}
		return Promise.resolve();
	}

	function syncFullscreenButton(on) {
		var btn = document.getElementById('psn-dock-fullscreen');
		if (!btn) return;
		var label = btn.querySelector('span');
		if (label) label.textContent = on ? 'Exit full' : 'Fullscreen';
		btn.setAttribute('title', on ? 'Exit fullscreen (F11)' : 'Fullscreen (F11)');
		btn.setAttribute('aria-pressed', on ? 'true' : 'false');
	}

	document.addEventListener('fullscreenchange', function () {
		syncFullscreenButton(!!document.fullscreenElement);
	});

	function ensureDock() {
		if (state.open) return;
		var header = document.getElementById('header');
		if (!header) return;
		var dock = document.getElementById('psn-dock');
		if (dock && dock.parentNode === header) {
			dock.classList.toggle('psn-dock-vertical', header.classList.contains('header-vertical'));
			updateDockBadge();
			return;
		}
		if (!dock) {
			dock = document.createElement('div');
			dock.id = 'psn-dock';
			dock.className = 'psn-dock';
			dock.innerHTML =
				'<button type="button" class="psn-dock-btn" data-psn-open="dex" title="Pokédex">' + ICON_DEX + '<span>Dex</span></button>' +
				'<button type="button" class="psn-dock-btn" data-psn-open="types" title="Type chart">' + ICON_TYPES + '<span>Types</span></button>' +
				'<button type="button" class="psn-dock-btn" data-psn-open="settings" title="Settings">' + ICON_SETTINGS + '<span>Settings</span><span class="psn-dock-dot" id="psn-dock-update-dot" hidden></span></button>' +
				'<button type="button" class="psn-dock-btn" data-psn-action="fullscreen" id="psn-dock-fullscreen" title="Fullscreen (F11)" aria-pressed="false">' + ICON_FULLSCREEN + '<span>Fullscreen</span></button>';
			dock.addEventListener('click', function (ev) {
				var btn = ev.target && ev.target.closest ? ev.target.closest('[data-psn-open],[data-psn-action]') : null;
				if (!btn) return;
				ev.preventDefault();
				ev.stopPropagation();
				if (btn.getAttribute('data-psn-action') === 'fullscreen') {
					toggleFullscreen();
					return;
				}
				var tab = btn.getAttribute('data-psn-open');
				if (tab === 'dex') api.openDex();
				else if (tab === 'types') api.openTypes();
				else api.openSettings(state.updateRelease ? 'updates' : undefined);
			});
		}
		dock.classList.toggle('psn-dock-vertical', header.classList.contains('header-vertical'));
		header.appendChild(dock);
		updateDockBadge();
	}

	if (document.body) {
		ensureDock();
	} else {
		document.addEventListener('DOMContentLoaded', ensureDock);
	}

	/* ------------------------------------------------------------------ */
	/* Hover stat card                                                     */
	/* ------------------------------------------------------------------ */

	var hoverCard = null;

	function ensureHoverCard() {
		if (hoverCard) return hoverCard;
		hoverCard = document.createElement('div');
		hoverCard.id = 'psn-hovercard';
		hoverCard.className = 'psn-hovercard';
		hoverCard.setAttribute('hidden', '');
		document.body.appendChild(hoverCard);
		return hoverCard;
	}

	function buildNameMap() {
		if (state.nameMap) return state.nameMap;
		var map = {};
		var entries = getEntries();
		for (var i = 0; i < entries.length; i++) {
			var id = toId(entries[i].name);
			if (id && !map[id]) map[id] = entries[i];
		}
		state.nameMap = map;
		return map;
	}

	function lookupName(text) {
		if (!text) return null;
		var map = buildNameMap();
		var key = toId(text);
		if (map[key]) return map[key];
		// strip common battle prefixes/suffixes and try again
		var clean = String(text).replace(/\(([MF])\)/g, '').replace(/\b(foe|ally|the opposing)\b/gi, '').replace(/[^A-Za-z0-9-]/g, '');
		key = toId(clean);
		return map[key] || null;
	}

	function buildIconMap() {
		if (state.iconMap) return state.iconMap;
		var map = {};
		var idx = window.BattlePokemonIconIndexes;
		if (idx) {
			for (var k in idx) {
				if (!Object.prototype.hasOwnProperty.call(idx, k)) continue;
				var n = idx[k];
				if (n && !(n in map)) map[n] = k;
			}
		}
		var sprites = window.BattlePokemonSprites;
		if (sprites) {
			for (var s in sprites) {
				if (!Object.prototype.hasOwnProperty.call(sprites, s)) continue;
				var sn = sprites[s] && sprites[s].num;
				if (sn && !(sn in map)) map[sn] = s;
			}
		}
		var entries = getEntries();
		for (var i = 0; i < entries.length; i++) {
			var num = entries[i].num;
			if (num && !(num in map)) map[num] = entries[i].id;
		}
		state.iconMap = map;
		return map;
	}

	function speciesFromPicon(picon) {
		if (!picon) return null;
		var bgPos = '';
		var bgImg = '';
		try {
			var cs = window.getComputedStyle(picon);
			bgPos = cs.backgroundPosition || '';
			bgImg = cs.backgroundImage || '';
		} catch (e) {}
		if (!bgPos && picon.style) bgPos = picon.style.backgroundPosition || '';
		if (!bgImg && picon.style) bgImg = picon.style.backgroundImage || '';
		if (bgImg.indexOf('pokeball') >= 0) return null;
		var m = /(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px/.exec(bgPos);
		if (!m) return null;
		var left = Math.abs(parseFloat(m[1]));
		var top = Math.abs(parseFloat(m[2]));
		var num = Math.round(top / 30) * 12 + Math.round(left / 40);
		if (!num) return null;
		var map = buildIconMap();
		var id = map[num];
		return id ? dexEntry(id) : null;
	}

	function findSpeciesInText(text) {
		if (!text) return null;
		var map = buildNameMap();
		var tokens = String(text).split(/[\s,.;:!?()"“”]+/);
		var best = null;
		for (var i = 0; i < tokens.length; i++) {
			var token = tokens[i].replace(/^[^A-Za-z0-9-]+|[^A-Za-z0-9-]+$/g, '');
			if (!token) continue;
			var id = toId(token);
			var entry = map[id];
			if (entry) {
				if (!best || entry.name.length > best.name.length) best = entry;
			}
		}
		return best;
	}

	function inBattleRoom(el) {
		if (!el || !el.closest) return false;
		if (el.closest('.battle, .battle-log, .battle-controls')) return true;
		var room = el.closest('[id^="room-battle-"]');
		return !!room;
	}

	function findSpeciesForTarget(el) {
		if (!el || !el.closest) return null;
		var btn = el.closest('.switchmenu button');
		if (btn) {
			var text = (btn.textContent || '').trim();
			var direct = lookupName(text) || findSpeciesInText(text);
			if (direct) return direct;
			var icon = btn.querySelector('.picon');
			if (icon) return speciesFromPicon(icon);
		}
		var picon = el.closest('.picon');
		if (picon) {
			var ctx = picon.closest('.chat, .battle-history, p, li');
			var fromText = findSpeciesInText(ctx ? ctx.textContent : (picon.parentElement ? picon.parentElement.textContent : ''));
			if (fromText) return fromText;
			var fromIcon = speciesFromPicon(picon);
			if (fromIcon) return fromIcon;
			if (picon.parentElement) {
				var parentMatch = findSpeciesInText(picon.parentElement.textContent);
				if (parentMatch) return parentMatch;
			}
			return null;
		}
		var line = el.closest('.battle-log .battle-history, .battle-log .chat');
		if (line) {
			var text = line.textContent || '';
			if (text.length < 400) return findSpeciesInText(text);
		}
		return null;
	}

	function hoverCardHtml(species) {
		var abilities = abilityList(species).map(function (a) { return esc(a.name); }).join(' · ');
		var match = matchups(species);
		var weak = match.weak.length
			? '<div class="psn-hc-weak"><span>Weak</span>' + match.weak.map(function (w) {
				return typeBadge(w.type) + (w.mult > 2 ? '<b>' + multText(w.mult) + '</b>' : '');
			}).join('') + '</div>'
			: '';
		return '<div class="psn-hc-head">' +
				spriteImgHtml(species, 'animated', 'psn-hc-sprite', '') +
				'<div class="psn-hc-title"><div class="psn-hc-name">' + esc(species.name) +
				'<span class="psn-hc-num">#' + String(species.num).padStart(3, '0') + '</span></div>' +
				'<div class="psn-hc-types">' + (species.types || []).map(typeBadge).join('') + '</div></div>' +
			'</div>' +
			(abilities ? '<div class="psn-hc-abilities">' + abilities + '</div>' : '') +
			statBarsHtml(species) + weak;
	}

	function positionHoverCard(x, y) {
		if (!hoverCard || hoverCard.hasAttribute('hidden')) return;
		var pad = 12;
		var w = hoverCard.offsetWidth || 280;
		var h = hoverCard.offsetHeight || 240;
		var left = x + 18;
		var top = y + 18;
		if (left + w + pad > window.innerWidth) left = Math.max(pad, x - w - 18);
		if (top + h + pad > window.innerHeight) top = Math.max(pad, window.innerHeight - h - pad);
		hoverCard.style.left = Math.round(left) + 'px';
		hoverCard.style.top = Math.round(top) + 'px';
	}

	function showHoverHtml(key, html) {
		var card = ensureHoverCard();
		if (state.hoverSpecies === key && !card.hasAttribute('hidden')) {
			positionHoverCard(state.mouseX, state.mouseY);
			return;
		}
		state.hoverSpecies = key;
		card.innerHTML = html;
		card.removeAttribute('hidden');
		positionHoverCard(state.mouseX, state.mouseY);
	}

	function showHoverCard(species) {
		showHoverHtml(species.id, hoverCardHtml(species));
	}

	function hideHoverCard() {
		state.hoverEl = null;
		state.hoverSpecies = null;
		if (state.hoverTimer) {
			clearTimeout(state.hoverTimer);
			state.hoverTimer = null;
		}
		if (hoverCard) hoverCard.setAttribute('hidden', '');
	}

	function onPointerOver(ev) {
		if (state.open) return;
		if (!loadNativeSettings().hoverStats) return;
		var target = ev.target;
		if (!target || !target.closest) return;
		if (target.closest('#psn-hovercard, #psn-overlay')) return;
		// A team ball in the battle HUD shows the battle card of the Pokémon
		// inside it (HP, status, conditions, known info, stats).
		var ball = target.closest('.innerbattle .teamicons .picon');
		if (ball) {
			if (!inBattleRoom(ball)) return;
			if (!ball.hasAttribute('data-psn-kind')) return;
			if (ball === state.hoverEl) return;
			state.mouseX = ev.clientX;
			state.mouseY = ev.clientY;
			state.hoverEl = ball;
			if (state.hoverTimer) clearTimeout(state.hoverTimer);
			state.hoverTimer = setTimeout(function () {
				state.hoverTimer = null;
				if (state.hoverEl !== ball) return;
				if (!document.body.contains(ball)) return;
				var stage = ball.closest('.innerbattle');
				var battle = stage ? battleForStage(stage) : null;
				if (!battle) return;
				var html = ballHoverHtml(ball, battle);
				var key = 'ball:' + (ball.getAttribute('data-psn-side') || '') + ':' +
					(ball.getAttribute('data-psn-idx') || ball.getAttribute('data-psn-tip') || '');
				if (html && !state.open) showHoverHtml(key, html);
			}, 90);
			return;
		}
		var candidate = target.closest('.picon, .switchmenu button, .battle-log .battle-history, .battle-log .chat');
		if (!candidate) return;
		if (!inBattleRoom(candidate)) return;
		if (candidate === state.hoverEl) return;
		state.mouseX = ev.clientX;
		state.mouseY = ev.clientY;
		if (!findSpeciesForTarget(candidate)) return;
		state.hoverEl = candidate;
		if (state.hoverTimer) clearTimeout(state.hoverTimer);
		state.hoverTimer = setTimeout(function () {
			state.hoverTimer = null;
			if (state.hoverEl !== candidate) return;
			if (!document.body.contains(candidate)) return;
			var species = findSpeciesForTarget(candidate);
			if (species && !state.open) showHoverCard(species);
		}, 150);
	}

	function onPointerOut(ev) {
		if (!state.hoverEl) return;
		var related = ev.relatedTarget;
		if (related && state.hoverEl.contains && state.hoverEl.contains(related)) return;
		hideHoverCard();
	}

	function onPointerMove(ev) {
		if (!state.hoverEl) return;
		state.mouseX = ev.clientX;
		state.mouseY = ev.clientY;
		if (hoverCard && !hoverCard.hasAttribute('hidden')) {
			if (state.rafPending) return;
			state.rafPending = true;
			var self = this;
			window.requestAnimationFrame(function () {
				state.rafPending = false;
				positionHoverCard(state.mouseX, state.mouseY);
			});
		}
	}

	document.addEventListener('mouseover', onPointerOver, true);
	document.addEventListener('mouseout', onPointerOut, true);
	document.addEventListener('mousemove', onPointerMove, true);
	document.addEventListener('scroll', function () { hideHoverCard(); }, true);
	window.addEventListener('blur', function () { hideHoverCard(); });

	/* ------------------------------------------------------------------ */
	/* Battle HUD: doubles stat bars and the Poké Ball team row            */
	/* ------------------------------------------------------------------ */

	// Doubles and FFA: Showdown stacks the two bars of one side 22 px apart.
	// native-ui.js puts the name and the HP badge in a header row, the status
	// and stat-change chips on their own line below it (wrapping inside the
	// panel), and the HP track below that. A long name never runs under the
	// chips. The bars keep Showdown's own left/top values; the lower bar of
	// each side is shifted down with a transform when the upper bar grows, so
	// stacked bars never cover each other.
	var BOOST_STATS = { atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe', accuracy: 'Acc', evasion: 'Eva' };
	var STATUS_LABELS = { brn: 'BRN', psn: 'PSN', tox: 'TOX', par: 'PAR', slp: 'SLP', frz: 'FRZ' };
	var EFFECT_LABELS = {
		charged: 'Charged', confusion: 'Confused', leechseed: 'Leech Seed', partiallytrapped: 'Partially Trapped',
		perishsong: 'Perish Song', smackdown: 'Smack Down', focusenergy: 'Focus Energy', aquaring: 'Aqua Ring',
		ingrain: 'Ingrain', magnetrise: 'Magnet Rise', telekinesis: 'Telekinesis', stockpile: 'Stockpiled',
		flashfire: 'Flash Fire', slowstart: 'Slow Start', truant: 'Truant', disable: 'Disabled', encore: 'Encored',
		taunt: 'Taunted', torment: 'Tormented', imprison: 'Imprison', healblock: 'Heal Block', embargo: 'Embargo',
		attract: 'Infatuated', nightmare: 'Nightmare', curse: 'Cursed', substitute: 'Substitute', protect: 'Protected',
		endure: 'Enduring', banefulbunker: 'Baneful Bunker', spikyshield: 'Spiky Shield', obstruct: 'Obstruct',
		silktrap: 'Silk Trap', burningbulwark: 'Burning Bulwark', kingsshield: "King's Shield", roost: 'Roost',
		yawn: 'Yawn', destinybond: 'Destiny Bond', bide: 'Bide', uproar: 'Uproar', rollout: 'Rollout',
		iceball: 'Ice Ball', twoturnmove: 'Charging', choicelock: 'Choice locked', meanlook: 'Mean Look',
		block: 'Block', spiderweb: 'Spider Web', octolock: 'Octolocked', noescape: 'Trapped', trapped: 'Trapped',
		dynamax: 'Dynamaxed', glaiverush: 'Glaive Rush', mustrecharge: 'Recharging', typechange: 'Type changed',
	};
	var HIDDEN_EFFECTS = { itemremoved: 1, abilityremoved: 1, typeadd: 1, formechange: 1 };
	var BAD_EFFECTS = {
		confusion: 1, leechseed: 1, partiallytrapped: 1, perishsong: 1, yawn: 1, curse: 1, nightmare: 1, attract: 1,
		taunt: 1, encore: 1, disable: 1, torment: 1, imprison: 1, healblock: 1, embargo: 1, smackdown: 1,
	};
	var GOOD_EFFECTS = {
		focusenergy: 1, flashfire: 1, stockpile: 1, charged: 1, aquaring: 1, ingrain: 1, magnetrise: 1,
		substitute: 1, protect: 1, endure: 1, roost: 1,
	};

	function effectLabel(id) {
		id = toId(id);
		if (!id) return '';
		if (EFFECT_LABELS[id]) return EFFECT_LABELS[id];
		var tables = [window.BattleMovedex, window.BattleAbilities, window.BattleItems, window.BattlePokedex];
		for (var i = 0; i < tables.length; i++) {
			var table = tables[i];
			if (table && table[id] && table[id].name) return table[id].name;
		}
		return id.charAt(0).toUpperCase() + id.slice(1);
	}

	function boostText(stage) {
		var value = stage > 0 ? (2 + stage) / 2 : 2 / (2 - stage);
		return String(+value.toFixed(2)) + '×';
	}

	// Everything that is currently on a Pokémon: status condition, stat
	// changes and every volatile / turn / move condition (Charged, Confused,
	// Leech Seed, Taunt, ...), as small chips.
	function battleConditions(poke) {
		var list = [];
		if (!poke) return list;
		if (poke.status && STATUS_LABELS[poke.status]) {
			list.push({ cls: poke.status, label: STATUS_LABELS[poke.status] });
		}
		for (var stat in BOOST_STATS) {
			if (!Object.prototype.hasOwnProperty.call(BOOST_STATS, stat)) continue;
			var stage = poke.boosts ? poke.boosts[stat] : 0;
			if (stage) list.push({ cls: stage > 0 ? 'good' : 'bad', label: boostText(stage) + ' ' + BOOST_STATS[stat] });
		}
		var groups = [poke.volatiles, poke.turnstatuses, poke.movestatuses];
		var seen = {};
		for (var g = 0; g < groups.length; g++) {
			var group = groups[g];
			if (!group) continue;
			for (var id in group) {
				if (!Object.prototype.hasOwnProperty.call(group, id)) continue;
				if (seen[id] || HIDDEN_EFFECTS[id]) continue;
				seen[id] = 1;
				var cls = BAD_EFFECTS[id] ? 'bad' : GOOD_EFFECTS[id] ? 'good' : 'neutral';
				list.push({ cls: cls, label: effectLabel(id) });
			}
		}
		return list;
	}

	// Showdown writes unknown effect tags as [[id]] (for example [[charged]]
	// for Bellibolt's Electromorphosis). Give them a readable name.
	function polishStatusChips(stage) {
		var spans = stage.querySelectorAll('.statbar .status span');
		for (var i = 0; i < spans.length; i++) {
			var span = spans[i];
			var m = /^\s*\[\[([^\]]+)\]\]\s*$/.exec(span.textContent || '');
			if (!m) continue;
			var label = effectLabel(m[1]);
			if (label) span.textContent = label;
		}
	}

	function restructureStatbars(stage) {
		var doubles = !!stage.querySelector('.statbar.rightstatbar');
		var bars = stage.querySelectorAll('.statbar');
		for (var i = 0; i < bars.length; i++) {
			var bar = bars[i];
			var hpbar = bar.querySelector(':scope > .hpbar');
			if (!hpbar) continue;
			if (!doubles) {
				var oldHead = bar.querySelector(':scope > .psn-barhead');
				if (oldHead) {
					var oldStrong = oldHead.querySelector('strong');
					var oldHp = oldHead.querySelector('.hptext');
					if (oldStrong) bar.insertBefore(oldStrong, oldHead);
					if (oldHp) hpbar.insertBefore(oldHp, hpbar.firstChild);
					oldHead.parentNode.removeChild(oldHead);
				}
				var oldStatus = bar.querySelector(':scope > .status');
				if (oldStatus) hpbar.appendChild(oldStatus);
				bar.classList.remove('psn-dbl');
				bar.style.removeProperty('--psn-dbl-shift');
				continue;
			}
			var head = bar.querySelector(':scope > .psn-barhead');
			if (!head) {
				head = document.createElement('div');
				head.className = 'psn-barhead';
				bar.insertBefore(head, bar.firstChild);
			}
			var strong = bar.querySelector(':scope > strong');
			if (strong && strong.parentNode !== head) head.appendChild(strong);
			var hptext = hpbar.querySelector(':scope > .hptext') || bar.querySelector('.hptext');
			if (hptext && hptext.parentNode !== head) head.appendChild(hptext);
			var status = bar.querySelector(':scope > .status') || hpbar.querySelector(':scope > .status');
			if (status && status.parentNode !== bar) bar.insertBefore(status, hpbar);
			if (!bar.classList.contains('psn-dbl')) bar.classList.add('psn-dbl');
		}
		if (doubles) layoutDoublesBars(stage);
	}

	// Extra space the lower bar of each side needs when the upper bar is
	// taller than the default 22 px stacking step.
	function layoutDoublesBars(stage) {
		// Your side (rstatbar): slot 0 (leftstatbar) is the upper bar, slot 1
		// (rightstatbar) the lower one. Opponent (lstatbar): slot 1 is upper.
		var pairs = [
			[stage.querySelector('.statbar.psn-dbl.rstatbar.leftstatbar'), stage.querySelector('.statbar.psn-dbl.rstatbar.rightstatbar'), 22],
			[stage.querySelector('.statbar.psn-dbl.lstatbar.rightstatbar'), stage.querySelector('.statbar.psn-dbl.lstatbar.leftstatbar'), 24],
		];
		for (var i = 0; i < pairs.length; i++) {
			var upper = pairs[i][0];
			var lower = pairs[i][1];
			if (!upper || !lower) continue;
			var value = Math.max(0, Math.ceil(upper.offsetHeight + 2 - pairs[i][2]));
			if (lower.style.getPropertyValue('--psn-dbl-shift') !== value + 'px') {
				lower.style.setProperty('--psn-dbl-shift', value + 'px');
			}
		}
	}

	function battleForStage(stage) {
		var room = stage.closest('.ps-room');
		var roomid = room && room.id ? room.id.replace(/^room-/, '') : '';
		var psRoom = roomid && window.PS && PS.rooms ? PS.rooms[roomid] : null;
		return (psRoom && psRoom.battle) || null;
	}

	// Wrap the two .teamicons groups of a team in one .psn-ballrow so they
	// share one pill; the name label sits below it.
	function layoutTeamHud(stage) {
		var trainers = stage.querySelectorAll('.leftbar > .trainer, .rightbar > .trainer');
		for (var i = 0; i < trainers.length; i++) {
			var trainer = trainers[i];
			var rows = trainer.querySelectorAll(':scope > .teamicons');
			if (rows.length && !trainer.querySelector(':scope > .psn-ballrow')) {
				var row = document.createElement('div');
				row.className = 'psn-ballrow';
				trainer.insertBefore(row, rows[0]);
				for (var r = 0; r < rows.length; r++) row.appendChild(rows[r]);
			}
		}
	}

	// Turn each team slot into a small Poké Ball: red for a healthy Pokémon,
	// yellow when it has a status condition, grey when it has fainted. Hover
	// text comes from the battle data; never-revealed Pokémon only say so.
	// Your own team always resolves from the battle data, so it never says
	// "Not revealed".
	function tagTeamHud(stage) {
		var battle = battleForStage(stage);
		var trainers = stage.querySelectorAll('.leftbar > .trainer, .rightbar > .trainer');
		for (var t = 0; t < trainers.length; t++) {
			var trainer = trainers[t];
			var ownTrainer = trainer.classList.contains('trainer-near');
			var icons = trainer.querySelectorAll('.teamicons .picon');
			for (var i = 0; i < icons.length; i++) {
				var icon = icons[i];
				var code = icon.getAttribute('data-tooltip') || '';
				var m = /^pokemon\|(\d+)\|(\d+)(?:\|(.+))?$/.exec(code);
				var raw = icon.getAttribute('data-psn-raw');
				if (!raw) {
					if (m) raw = m[3] === 'illusion' ? 'illusion' : 'poke';
					else {
						var title = icon.getAttribute('title') || '';
						var label = icon.getAttribute('aria-label') || '';
						if (/illusion/i.test(title + ' ' + label)) raw = 'illusion';
						else if (title || label) raw = 'unrevealed';
						else raw = 'empty';
						icon.setAttribute('data-psn-raw', raw);
						if (title) icon.removeAttribute('title');
					}
				}
				var kind = raw;
				var side = null;
				var idx = -1;
				if (m && m[3] !== 'illusion' && battle && battle.sides) {
					side = battle.sides[+m[1]] || null;
					idx = +m[2];
				} else if (ownTrainer && battle && battle.nearSide) {
					side = battle.nearSide;
					idx = i;
					kind = 'poke';
				}
				var poke = side && side.pokemon && idx >= 0 ? side.pokemon[idx] : null;
				var cls = '';
				var tip = '';
				if (kind === 'empty') {
					cls = 'psn-ball-empty';
				} else if (kind === 'illusion') {
					tip = 'Unrevealed Illusion user';
				} else if (kind !== 'poke' || !poke) {
					tip = 'Not revealed';
				} else {
					var fainted = !!poke.fainted || (!!poke.ident && poke.maxhp > 0 && poke.hp <= 0);
					var name = poke.name || poke.speciesForme || 'Pokémon';
					if (poke.name && poke.speciesForme && poke.name !== poke.speciesForme) {
						name += ' (' + poke.speciesForme + ')';
					}
					var parts = [name];
					if (poke.level) parts.push('L' + poke.level);
					if (fainted) {
						cls = 'psn-ball-fainted';
						parts.push('Fainted');
					} else if (poke.maxhp > 0) {
						var pct = poke.hp >= poke.maxhp ? 100 : Math.max(1, Math.ceil(100 * poke.hp / poke.maxhp));
						parts.push(pct + '%');
					}
					if (poke.status) {
						if (!fainted) cls = 'psn-ball-status';
						parts.push(STATUS_LABELS[poke.status] || String(poke.status).toUpperCase());
					}
					tip = parts.join(' · ');
				}
				icon.classList.remove('psn-ball-status', 'psn-ball-fainted', 'psn-ball-empty', 'has-tooltip');
				if (cls) icon.classList.add(cls);
				if (kind === 'poke' && poke) {
					icon.setAttribute('data-psn-side', String(side.n));
					icon.setAttribute('data-psn-idx', String(idx));
				} else {
					icon.removeAttribute('data-psn-side');
					icon.removeAttribute('data-psn-idx');
				}
				icon.setAttribute('data-psn-kind', kind);
				if (tip) icon.setAttribute('data-psn-tip', tip);
				else icon.removeAttribute('data-psn-tip');
			}
		}
	}

	function knownRow(label, value) {
		return '<div class="psn-hc-row"><span>' + esc(label) + '</span><b>' + esc(value) + '</b></div>';
	}

	// Hover card for a team ball: what is inside the ball right now (HP,
	// status, stat changes, every other condition) plus the known info
	// (ability, item, Tera type, moves) and the stats. Your own Pokémon show
	// their full set from the battle request.
	function ballHoverHtml(icon, battle) {
		var kind = icon.getAttribute('data-psn-kind') || '';
		var tipText = icon.getAttribute('data-psn-tip') || 'Not revealed';
		if (kind !== 'poke') {
			return '<div class="psn-hc-head"><div class="psn-hc-title"><div class="psn-hc-name">' + esc(tipText) + '</div></div></div>';
		}
		var side = battle.sides[+icon.getAttribute('data-psn-side')];
		var idx = +icon.getAttribute('data-psn-idx');
		if (!side || !side.pokemon || !side.pokemon[idx]) return '';
		var poke = side.pokemon[idx];
		var own = side === battle.nearSide;
		var server = own && battle.myPokemon ? battle.myPokemon[idx] : null;
		var speciesId = toId(poke.speciesForme || poke.name || '');
		var species = dexEntry(speciesId) || { name: poke.speciesForme || poke.name || 'Pokémon', types: [], baseStats: {} };
		var name = poke.name || poke.speciesForme || 'Pokémon';
		var nick = poke.name && poke.speciesForme && poke.name !== poke.speciesForme
			? ' <span class="psn-hc-sub">(' + esc(poke.speciesForme) + ')</span>' : '';
		var lvl = poke.level ? ' <span class="psn-hc-sub">L' + poke.level + '</span>' : '';
		var html = '<div class="psn-hc-head">' +
			spriteImgHtml(species, 'animated', 'psn-hc-sprite', '') +
			'<div class="psn-hc-title"><div class="psn-hc-name">' + esc(name) + nick + lvl + '</div>' +
			'<div class="psn-hc-types">' + (species.types || []).map(typeBadge).join('') +
			(own ? '<span class="psn-hc-own">Your team</span>' : '') + '</div></div>' +
			'</div>';
		var fainted = !!poke.fainted || (!!poke.ident && poke.maxhp > 0 && poke.hp <= 0);
		var hpPct = 0;
		var hpKnown = poke.maxhp > 0 && (own || !!poke.ident || poke.hp !== 1000);
		if (poke.maxhp > 0) hpPct = poke.hp >= poke.maxhp ? 100 : Math.max(0, Math.ceil(100 * poke.hp / poke.maxhp));
		var state = '';
		if (fainted) {
			state += '<span class="psn-hc-fainted">Fainted</span>';
		} else if (hpKnown) {
			state += '<span class="psn-hc-hpbar"><span class="' + (hpPct > 50 ? 'good' : hpPct > 20 ? 'warn' : 'bad') +
				'" style="width:' + Math.max(2, hpPct) + '%"></span></span>' +
				'<b class="psn-hc-hpnum">' + (own && poke.maxhp !== 1000 ? poke.hp + ' / ' + poke.maxhp + ' · ' : '') + hpPct + '%</b>';
		}
		html += '<div class="psn-hc-state">' + state + '</div>';
		var conds = battleConditions(poke);
		if (conds.length) {
			html += '<div class="psn-hc-chips">' + conds.map(function (c) {
				return '<span class="psn-hc-chip psn-hc-' + c.cls + '">' + esc(c.label) + '</span>';
			}).join('') + '</div>';
		}
		var ability = (server && (server.ability || server.baseAbility)) || poke.ability || poke.baseAbility || '';
		if (ability === '(suppressed)') ability = 'Suppressed';
		var item = (server && server.item) || poke.item || '';
		if (/^\(/.test(item)) item = '';
		var tera = (server && (server.terastallized || server.teraType)) || poke.terastallized || poke.teraType || '';
		var moves = [];
		if (server && server.moves && server.moves.length) moves = server.moves.slice();
		else if (poke.moveTrack) {
			for (var i = 0; i < poke.moveTrack.length; i++) {
				var mv = String(poke.moveTrack[i][0] || '');
				if (!mv || mv.charAt(0) === '*') continue;
				var mid = toId(mv);
				if (mid && moves.indexOf(mid) < 0) moves.push(mid);
			}
		}
		var moveNames = moves.map(effectLabel);
		html += '<div class="psn-hc-known">' +
			knownRow('Ability', ability ? effectLabel(ability) : 'Unknown') +
			knownRow('Item', item ? effectLabel(item) : 'Unknown') +
			knownRow('Tera', tera ? effectLabel(tera) : 'Unknown') +
			knownRow('Moves', moveNames.length ? moveNames.join(' · ') : 'Unknown') +
			'</div>';
		if (server && server.stats) {
			var statKeys = [['atk', 'Atk'], ['def', 'Def'], ['spa', 'SpA'], ['spd', 'SpD'], ['spe', 'Spe']];
			var statHtml = '<div class="psn-hc-stats">';
			for (var s = 0; s < statKeys.length; s++) {
				var sv = server.stats[statKeys[s][0]];
				statHtml += '<div class="psn-hc-stat"><small>' + statKeys[s][1] + '</small><b>' + (sv == null ? '–' : sv) + '</b></div>';
			}
			statHtml += '</div>';
			html += '<div class="psn-hc-section">Current stats</div>' + statHtml;
		} else {
			html += '<div class="psn-hc-section">Base stats</div>' + statBarsHtml(species);
		}
		return html;
	}

	function refreshBattleHuds() {
		var stages = document.querySelectorAll('.ps-room .innerbattle');
		for (var i = 0; i < stages.length; i++) {
			restructureStatbars(stages[i]);
			polishStatusChips(stages[i]);
			layoutTeamHud(stages[i]);
			tagTeamHud(stages[i]);
		}
	}

	var scanScheduled = false;
	function scheduleScan() {
		if (scanScheduled) return;
		scanScheduled = true;
		window.requestAnimationFrame(function () {
			scanScheduled = false;
			ensureDock();
			refreshBattleHuds();
		});
	}

	function scanBattleBars() {
		ensureDock();
		refreshBattleHuds();
	}

	/* ------------------------------------------------------------------ */
	/* Boot                                                                */
	/* ------------------------------------------------------------------ */

	function startObservers() {
		if (!document.body) return;
		applyNativeSettings();
		// Remove the saved size from the old resizable battle bar, if any.
		try { window.localStorage.removeItem('psn_battle_controls_height'); } catch (e) {}
		var observer = new MutationObserver(function (mutations) {
			for (var i = 0; i < mutations.length; i++) {
				if (mutations[i].type === 'childList') {
					scheduleScan();
					return;
				}
			}
		});
		observer.observe(document.body, { childList: true, subtree: true });
		scheduleScan();
	}

	if (document.body) {
		startObservers();
	} else {
		document.addEventListener('DOMContentLoaded', startObservers);
	}

	// If the client's sound preference changes from its own panel, keep the
	// settings overlay in step.
	try {
		if (window.PS && PS.prefs && typeof PS.prefs.subscribeAndRun === 'function') {
			var attempts = 0;
			var wait = setInterval(function () {
				if (window.PS && PS.prefs && typeof PS.prefs.subscribeAndRun === 'function') {
					clearInterval(wait);
					if (typeof PS.prefs.subscribe === 'function') {
						PS.prefs.subscribe(function (key) {
							if (!key || key === 'theme' || key === 'mute' || key === 'musicvolume' || key === 'effectvolume' || key === 'notifvolume') {
								if (state.open && state.tab === 'settings') refreshSettings();
							}
						});
					}
				} else if (++attempts > 300) {
					clearInterval(wait);
				}
			}, 100);
		}
	} catch (e) {}

		var api = {
		openDex: function (query) { openOverlay('dex', query); },
		openTypes: function () { openOverlay('types'); },
		openSettings: function (category) { openOverlay('settings', null, category); },
		open: function (tab) { openOverlay(tab || 'dex'); },
		close: closeOverlay,
		refreshBattleBars: scanBattleBars,
		checkForUpdates: checkForUpdates,
		showUpdatePopup: function (release) { showUpdatePopup(release || state.updateRelease); },
		refreshSettings: refreshSettings,
		toggleFullscreen: toggleFullscreen,
	};

	// Apply saved native settings (zoom, motion, compact chat) right away.
	applyNativeSettings();

	// Embedded Showdex: floating tab and optional startup load (desktop app only).
	setTimeout(startupShowdex, 400);

	// Show the change log of the version that the last update installed (native app only).
	setTimeout(checkInstalledUpdate, 600);

	// Check GitHub for a new release shortly after startup (native app only).
	setTimeout(startupUpdateCheck, 2500);

	window.PSNativeUI = api;
})();
