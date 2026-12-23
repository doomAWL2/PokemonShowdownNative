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
			try {
				document.body.style.zoom = s.uiZoom === 100 ? '' : String(s.uiZoom / 100);
			} catch (e) {}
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

	function spriteUrl(entry, animated) {
		var id = (entry && (entry.spriteid || entry.id)) || '';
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

	function abilityList(species) {
		var out = [];
		var abilities = species.abilities || {};
		var labels = { '0': 'Ability', '1': 'Ability', H: 'Hidden ability', S: 'Special ability' };
		for (var key in abilities) {
			if (!Object.prototype.hasOwnProperty.call(abilities, key)) continue;
			var name = abilities[key];
			if (!name) continue;
			var info = (window.BattleAbilities || {})[toId(name)] || {};
			out.push({
				key: key,
				label: labels[key] || (key === 'H' ? 'Hidden ability' : 'Ability'),
				name: name,
				desc: info.shortDesc || info.desc || '',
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

	function matchups(species) {
		var chart = window.BattleTypeChart || {};
		var defTypes = species.types || [];
		var weak = [], resist = [], immune = [], normal = [];
		for (var i = 0; i < TYPES.length; i++) {
			var atk = TYPES[i];
			var mult = 1;
			var immuneHit = false;
			for (var j = 0; j < defTypes.length; j++) {
				var row = chart[defTypes[j]];
				if (!row || !row.damageTaken) continue;
				var code = row.damageTaken[atk];
				if (code === 1) mult *= 2;
				else if (code === 2) mult *= 0.5;
				else if (code === 3) { immuneHit = true; break; }
			}
			if (immuneHit) {
				immune.push({ type: atk, mult: 0 });
			} else {
				if (mult > 1) weak.push({ type: atk, mult: mult });
				else if (mult < 1) resist.push({ type: atk, mult: mult });
				else normal.push({ type: atk, mult: mult });
			}
		}
		weak.sort(function (a, b) { return b.mult - a.mult; });
		resist.sort(function (a, b) { return a.mult - b.mult; });
		return { weak: weak, resist: resist, immune: immune, normal: normal };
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
	/* Overlay shell                                                       */
	/* ------------------------------------------------------------------ */

	var root = null;

	var ICON_CAT_APPEARANCE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5 14.5 8 8 14.5 1.5 8z" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
	var ICON_CAT_AUDIO = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3.2v10.4L5 10H2z" fill="currentColor"/><path d="M11 5.4a3.6 3.6 0 0 1 0 5.2M12.8 3.8a6 6 0 0 1 0 8.4" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
	var ICON_CAT_BATTLE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 13.5 9.5 6.5M6.5 2.5l7 7M10.5 14l3.5-3.5M2 6l4-4" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="square"/></svg>';
	var ICON_CAT_CHAT = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12v8H7l-3 3v-3H2z" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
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
						'<div id="psn-type-grid-wrap" class="psn-type-grid-wrap"></div>' +
					'</div>' +
					'<div class="psn-pane" data-psn-pane="settings" role="tabpanel">' +
						'<div class="psn-settings-layout">' +
							'<nav class="psn-subnav" role="tablist" aria-label="Settings categories" aria-orientation="vertical">' +
								'<button type="button" class="psn-subnav-item" data-psn-settings-cat="appearance" role="tab">' + ICON_CAT_APPEARANCE + '<span>Appearance</span></button>' +
								'<button type="button" class="psn-subnav-item" data-psn-settings-cat="audio" role="tab">' + ICON_CAT_AUDIO + '<span>Audio</span></button>' +
								'<button type="button" class="psn-subnav-item" data-psn-settings-cat="battle" role="tab">' + ICON_CAT_BATTLE + '<span>Battle</span></button>' +
								'<button type="button" class="psn-subnav-item" data-psn-settings-cat="chat" role="tab">' + ICON_CAT_CHAT + '<span>Chat</span></button>' +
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
									'<section class="psn-card">' +
										'<h3 class="psn-h3">Battle bar</h3>' +
										'<p class="psn-muted">Drag the bar at the top of the moves and switch panel to resize it. Your size is remembered.</p>' +
										'<p class="psn-hint" id="psn-bar-height-info">Current height: default</p>' +
										'<div class="psn-actions">' +
											'<button type="button" class="psn-btn" id="psn-reset-bar">Reset battle bar size</button>' +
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
									'</section>' +
									'<section class="psn-card">' +
										'<p class="psn-muted">Timestamps, join and leave messages, highlights and other chat options live in the client\'s own options window.</p>' +
										'<div class="psn-actions">' +
											'<button type="button" class="psn-btn" id="psn-open-client-options">Open client options</button>' +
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
										'<p class="psn-muted psn-history-hint">Prefer an older release, or want to reinstall the current one? Pick a version below. Installing downloads the Windows installer and starts it.</p>' +
										'<div id="psn-release-list" class="psn-release-list"></div>' +
									'</section>' +
								'</section>' +
								'<section class="psn-settings-cat" data-psn-settings-pane="about" role="tabpanel">' +
									'<div class="psn-cat-head"><h2 class="psn-h2">About</h2><p class="psn-muted">App information and links.</p></div>' +
									'<section class="psn-card">' +
										'<dl class="psn-about" id="psn-about"></dl>' +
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
				refreshSettings();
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
				saveNativeSettings(patch);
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
		root.querySelector('#psn-open-client-options').addEventListener('click', function () {
			closeOverlay();
			if (window.PS && typeof PS.join === 'function') PS.join('options');
		});
		root.querySelector('#psn-reset-bar').addEventListener('click', function () {
			api.resetBattleBar();
			refreshSettings();
			flashButton(this, 'Battle bar size reset');
		});

		return root;
	}

	function bindRange(selector, prefKey, outSelector) {
		var input = root.querySelector(selector);
		var out = root.querySelector(outSelector);
		input.addEventListener('input', function () {
			var value = Math.max(0, Math.min(100, Math.round(Number(input.value) || 0)));
			setPref(prefKey, value);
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
		positionBarHandle();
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
		positionBarHandle();
	}

	document.addEventListener('keydown', function (ev) {
		if (ev.key === 'Escape') {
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
				'<img class="psn-dex-thumb" loading="lazy" alt="" src="' + esc(spriteUrl(e, false)) + '" onerror="this.style.visibility=\'hidden\'">' +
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

	function renderDexDetail() {
		if (!root) return;
		var detail = root.querySelector('#psn-dex-detail');
		if (!detail) return;
		var species = getDexSelected();
		if (!species) {
			detail.innerHTML = '<div class="psn-empty">Pokédex data is not loaded.</div>';
			return;
		}
		var num = String(species.num).padStart(3, '0');
		var abilities = abilityList(species);
		var match = matchups(species);
		var family = familyInfo(species);
		var types = species.types || [];
		var otherForms = species.otherFormes || [];

		var abilityHtml = '';
		if (abilities.length) {
			abilityHtml = abilities.map(function (a) {
				return '<div class="psn-ability">' +
					'<div class="psn-ability-head"><b>' + esc(a.name) + '</b><span class="psn-tag">' + esc(a.label) + '</span></div>' +
					(a.desc ? '<div class="psn-ability-desc">' + esc(a.desc.replace(/\s+/g, ' ')) + '</div>' : '') +
					'</div>';
			}).join('');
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
		if (species.tier) meta.push(['Tier', species.tier]);
		if (species.heightm) meta.push(['Height', species.heightm + ' m']);
		if (species.weightkg) meta.push(['Weight', species.weightkg + ' kg']);
		if (species.eggGroups && species.eggGroups.length) meta.push(['Egg groups', species.eggGroups.join(', ')]);
		if (species.color) meta.push(['Colour', species.color]);
		if (species.genderRatio === undefined && !species.gender) {
			// genderless is common, no need to state it
		}
		var metaHtml = meta.map(function (pair) {
			return '<div class="psn-meta"><span>' + esc(pair[0]) + '</span><b>' + esc(pair[1]) + '</b></div>';
		}).join('');

		detail.innerHTML =
			'<div class="psn-detail-hero">' +
				'<div class="psn-sprite-wrap">' +
					'<img class="psn-sprite" alt="' + esc(species.name) + '" src="' + esc(spriteUrl(species, true)) + '"' +
					' onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src=\'' + esc(spriteUrl(species, false)) + '\';}else{this.style.visibility=\'hidden\';}">' +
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
					'<h3 class="psn-h3">Type matchups</h3>' +
					'<div class="psn-matchup-row"><span class="psn-matchup-label">Weak to</span><div class="psn-matchup-list">' + matchupChips(match.weak, 'Nothing') + '</div></div>' +
					'<div class="psn-matchup-row"><span class="psn-matchup-label">Resists</span><div class="psn-matchup-list">' + matchupChips(match.resist, 'Nothing') + '</div></div>' +
					'<div class="psn-matchup-row"><span class="psn-matchup-label">Immune to</span><div class="psn-matchup-list">' + matchupChips(match.immune, 'Nothing') + '</div></div>' +
				'</section>' +
			'</div>' +
			'<section class="psn-detail-section">' +
				'<h3 class="psn-h3">Abilities</h3>' +
				'<div class="psn-abilities">' + (abilityHtml || '<span class="psn-muted">No abilities listed.</span>') + '</div>' +
			'</section>' +
			chainHtml + formsHtml;
	}

	/* ------------------------------------------------------------------ */
	/* Type chart                                                          */
	/* ------------------------------------------------------------------ */

	function renderTypeGrid() {
		if (!root) return;
		var wrap = root.querySelector('#psn-type-grid-wrap');
		if (!wrap) return;
		var chart = window.BattleTypeChart || {};
		var html = '<table class="psn-type-table"><thead><tr>' +
			'<th class="psn-type-corner" scope="col"><span>ATK</span><span>DEF</span></th>';
		for (var d = 0; d < TYPES.length; d++) {
			var def = TYPES[d];
			html += '<th scope="col" class="psn-type-colhead' + (state.typeFocus === def ? ' is-focus' : '') + '">' +
				'<button type="button" data-psn-deftype="' + def + '" style="--psn-badge:' + (TYPE_COLORS[def] || '#666') + '">' + def + '</button></th>';
		}
		html += '</tr></thead><tbody>';
		for (var a = 0; a < TYPES.length; a++) {
			var atk = TYPES[a];
			html += '<tr><th scope="row" class="psn-type-rowhead"><span style="--psn-badge:' + (TYPE_COLORS[atk] || '#666') + '">' + atk + '</span></th>';
			for (var b = 0; b < TYPES.length; b++) {
				var defender = TYPES[b];
				var row = chart[defender] || chart[String(defender).toLowerCase()];
				var code = row && row.damageTaken ? row.damageTaken[atk] : 0;
				var cls = 'psn-type-cell';
				var label = '';
				if (code === 1) { cls += ' psn-cell-weak'; label = '2×'; }
				else if (code === 2) { cls += ' psn-cell-resist'; label = '½×'; }
				else if (code === 3) { cls += ' psn-cell-immune'; label = '0×'; }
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

	var SETTINGS_CATS = ['appearance', 'audio', 'battle', 'chat', 'updates', 'about'];

	function setSettingsCategory(cat) {
		if (SETTINGS_CATS.indexOf(cat) < 0) cat = 'appearance';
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

		var barInfo = root.querySelector('#psn-bar-height-info');
		if (barInfo) {
			var h = getStoredBarHeight();
			barInfo.textContent = h != null ? ('Current height: ' + Math.round(h) + 'px') : 'Current height: default';
		}

		var about = root.querySelector('#psn-about');
		if (about) {
			var info = nativeInfo();
			var rows = [
				['Version', 'v' + currentVersion()],
				['Mode', info.portable ? 'Portable (settings saved next to the exe)' : 'Installed (settings in AppData)'],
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

	function installRelease(tag, opts) {
		opts = opts || {};
		if (!tag || state.busyTag) return Promise.resolve();
		var statusEl = opts.statusEl || (root && root.querySelector('#psn-install-status'));
		if (!hasNativeBridge()) {
			setStatus(statusEl, 'Installing is only available in the desktop app.', 'error');
			return Promise.resolve();
		}
		state.busyTag = tag;
		state.installStatus = { text: 'Downloading the installer and starting it. This can take up to a minute…', kind: 'busy' };
		if (opts.acceptBtn) {
			opts.acceptBtn.disabled = true;
			opts.acceptBtn.textContent = 'Downloading…';
		}
		setStatus(statusEl, state.installStatus.text, 'busy');
		if (root) renderUpdates();
		updateDockBadge();
		return invokeRaw('install_release', { tag: tag }).then(function (msg) {
			state.busyTag = null;
			var text = (typeof msg === 'string' && msg) ? msg : ('Installer for ' + tag + ' started. The app will close.');
			state.installStatus = { text: text, kind: 'ok' };
			setStatus(statusEl, text, 'ok');
			if (opts.acceptBtn) { opts.acceptBtn.disabled = false; opts.acceptBtn.textContent = 'Update now'; }
			if (root) renderUpdates();
			updateDockBadge();
		}).catch(function (err) {
			state.busyTag = null;
			var text = errorText(err, 'Could not start the installer.');
			state.installStatus = { text: text, kind: 'error' };
			setStatus(statusEl, text, 'error');
			if (opts.acceptBtn) { opts.acceptBtn.disabled = false; opts.acceptBtn.textContent = 'Update now'; }
			if (root) renderUpdates();
			updateDockBadge();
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
				(busy ? '<span class="psn-spinner"></span>Downloading…' : (isCurrent ? 'Reinstall current version' : 'Install this version')) + '</button>';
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
							(state.busyTag === rel.tag ? '<span class="psn-spinner"></span>Downloading…' : 'Install update') + '</button>' +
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
	/* Header quick dock                                                   */
	/* ------------------------------------------------------------------ */

	var ICON_DEX = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2 8h4.2M9.8 8H14" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="8" r="2.1" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
	var ICON_TYPES = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.6" y="1.6" width="5.2" height="5.2" fill="currentColor"/><rect x="9.2" y="1.6" width="5.2" height="5.2" fill="currentColor" opacity=".55"/><rect x="1.6" y="9.2" width="5.2" height="5.2" fill="currentColor" opacity=".55"/><rect x="9.2" y="9.2" width="5.2" height="5.2" fill="currentColor"/></svg>';
	var ICON_SETTINGS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4.2h12M2 8h12M2 11.8h12" stroke="currentColor" stroke-width="1.4"/><circle cx="5.2" cy="4.2" r="1.7" fill="currentColor" stroke="none"/><circle cx="10.6" cy="8" r="1.7" fill="currentColor" stroke="none"/><circle cx="7" cy="11.8" r="1.7" fill="currentColor" stroke="none"/></svg>';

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
				'<button type="button" class="psn-dock-btn" data-psn-open="settings" title="Settings">' + ICON_SETTINGS + '<span>Settings</span><span class="psn-dock-dot" id="psn-dock-update-dot" hidden></span></button>';
			dock.addEventListener('click', function (ev) {
				var btn = ev.target && ev.target.closest ? ev.target.closest('[data-psn-open]') : null;
				if (!btn) return;
				ev.preventDefault();
				ev.stopPropagation();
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
				'<img class="psn-hc-sprite" alt="" src="' + esc(spriteUrl(species, true)) + '"' +
				' onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src=\'' + esc(spriteUrl(species, false)) + '\';}else{this.style.visibility=\'hidden\';}">' +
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

	function showHoverCard(species) {
		var card = ensureHoverCard();
		if (state.hoverSpecies === species.id && !card.hasAttribute('hidden')) {
			positionHoverCard(state.mouseX, state.mouseY);
			return;
		}
		state.hoverSpecies = species.id;
		card.innerHTML = hoverCardHtml(species);
		card.removeAttribute('hidden');
		positionHoverCard(state.mouseX, state.mouseY);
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
	/* Resizable battle controls                                           */
	/* ------------------------------------------------------------------ */

	var BAR_KEY = 'psn_battle_controls_height';
	var BAR_MIN = 150;

	function getStoredBarHeight() {
		try {
			var raw = window.localStorage.getItem(BAR_KEY);
			if (!raw) return null;
			var n = parseFloat(raw);
			return isFinite(n) && n >= BAR_MIN ? n : null;
		} catch (e) {
			return null;
		}
	}

	function maxBarHeight() {
		return Math.max(BAR_MIN + 40, Math.round(window.innerHeight * 0.7));
	}

	function clampBarHeight(h) {
		return Math.max(BAR_MIN, Math.min(maxBarHeight(), Math.round(h)));
	}

	// The client re-renders its battle controls with Preact, which can reset
	// inline styles and child nodes. So the size is applied through a class and
	// a CSS variable on <html>, and the drag handle is a separate fixed element
	// that follows the top edge of the visible controls.
	var barHandle = null;
	var barControls = null;

	function setBarHeight(height) {
		if (height == null) {
			document.body.classList.remove('psn-bar-sized');
			document.documentElement.style.removeProperty('--psn-bar-h');
			return;
		}
		height = clampBarHeight(height);
		document.documentElement.style.setProperty('--psn-bar-h', height + 'px');
		document.body.classList.add('psn-bar-sized');
	}

	function restoreBarHeight() {
		var h = getStoredBarHeight();
		if (h != null) {
			setBarHeight(h);
		} else {
			setBarHeight(null);
		}
	}

	function visibleBattleControls() {
		var controls = document.querySelectorAll('.battle-controls');
		for (var i = 0; i < controls.length; i++) {
			var el = controls[i];
			if (!el.offsetParent && el.getClientRects().length === 0) continue;
			var rect = el.getBoundingClientRect();
			if (rect.width < 40 || rect.height < 20) continue;
			if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
			return el;
		}
		return null;
	}

	function ensureBarHandle() {
		if (!barHandle) {
			barHandle = document.createElement('div');
			barHandle.id = 'psn-splitter';
			barHandle.className = 'psn-splitter';
			barHandle.setAttribute('role', 'separator');
			barHandle.setAttribute('aria-orientation', 'horizontal');
			barHandle.setAttribute('aria-label', 'Resize battle controls');
			barHandle.title = 'Drag to resize battle controls';
			barHandle.innerHTML = '<span class="psn-splitter-grip"></span>';
			barHandle.addEventListener('pointerdown', onBarPointerDown);
			barHandle.addEventListener('click', function (ev) {
				ev.preventDefault();
				ev.stopPropagation();
			});
			document.body.appendChild(barHandle);
		}
		return barHandle;
	}

	function positionBarHandle() {
		var handle = ensureBarHandle();
		if (state.open) {
			handle.setAttribute('hidden', '');
			return;
		}
		var controls = visibleBattleControls();
		barControls = controls;
		if (!controls) {
			handle.setAttribute('hidden', '');
			return;
		}
		var rect = controls.getBoundingClientRect();
		var top = rect.top;
		if (rect.top < 0) {
			// partially scrolled off: keep the handle at the visible top edge only
			// when the controls top is still on screen, otherwise hide it
			handle.setAttribute('hidden', '');
			return;
		}
		handle.removeAttribute('hidden');
		handle.style.left = Math.round(rect.left) + 'px';
		handle.style.top = Math.round(top - 6) + 'px';
		handle.style.width = Math.round(rect.width) + 'px';
	}

	function onBarPointerDown(ev) {
		if (ev.button !== undefined && ev.button !== 0) return;
		var controls = barControls || visibleBattleControls();
		if (!controls) return;
		ev.preventDefault();
		ev.stopPropagation();
		var handle = barHandle;
		var startY = ev.clientY;
		var startH = controls.offsetHeight || 200;
		try { handle.setPointerCapture(ev.pointerId); } catch (e) {}
		document.body.classList.add('psn-resizing-bar');
		function move(ev2) {
			var next = clampBarHeight(startH + (ev2.clientY - startY));
			setBarHeight(next);
			positionBarHandle();
		}
		function up() {
			document.body.classList.remove('psn-resizing-bar');
			handle.removeEventListener('pointermove', move);
			handle.removeEventListener('pointerup', up);
			handle.removeEventListener('pointercancel', up);
			try { handle.releasePointerCapture(ev.pointerId); } catch (e) {}
			var finalH = controls.offsetHeight || startH;
			try { window.localStorage.setItem(BAR_KEY, String(clampBarHeight(finalH))); } catch (e) {}
			setBarHeight(finalH);
		}
		handle.addEventListener('pointermove', move);
		handle.addEventListener('pointerup', up);
		handle.addEventListener('pointercancel', up);
	}

	var scanScheduled = false;
	function scheduleScan() {
		if (scanScheduled) return;
		scanScheduled = true;
		window.requestAnimationFrame(function () {
			scanScheduled = false;
			positionBarHandle();
			ensureDock();
		});
	}

	function scanBattleBars() {
		positionBarHandle();
		ensureDock();
	}

	function resetBattleBar() {
		try { window.localStorage.removeItem(BAR_KEY); } catch (e) {}
		setBarHeight(null);
		positionBarHandle();
	}

	window.addEventListener('resize', positionBarHandle);
	document.addEventListener('scroll', positionBarHandle, true);
	setInterval(positionBarHandle, 500);

	/* ------------------------------------------------------------------ */
	/* Boot                                                                */
	/* ------------------------------------------------------------------ */

	function startObservers() {
		if (!document.body) return;
		applyNativeSettings();
		restoreBarHeight();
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
							if (!key || key === 'theme' || key === 'mute' || key === 'musicvolume' || key === 'effectvolume') {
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
		resetBattleBar: resetBattleBar,
		refreshBattleBars: scanBattleBars,
		checkForUpdates: checkForUpdates,
		showUpdatePopup: function (release) { showUpdatePopup(release || state.updateRelease); },
		refreshSettings: refreshSettings,
	};

	// Apply saved native settings (zoom, motion, compact chat) right away.
	applyNativeSettings();

	// Check GitHub for a new release shortly after startup (native app only).
	setTimeout(startupUpdateCheck, 2500);

	window.PSNativeUI = api;
})();
