// Pokémon Showdown! native UI features.
//
// Adds four things on top of the official client, without touching its code:
//   - a Pokédex overlay (search, stats, matchups, evolution),
//   - an interactive type chart overlay,
//   - a settings overlay (theme, music and effects volume),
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
						'<div class="psn-settings">' +
							'<section class="psn-card">' +
								'<h2 class="psn-h2">Appearance</h2>' +
								'<div class="psn-field">' +
									'<div class="psn-field-label">Theme</div>' +
									'<div class="psn-segmented" id="psn-theme-seg" role="group" aria-label="Theme">' +
										'<button type="button" data-psn-theme="dark">Dark</button>' +
										'<button type="button" data-psn-theme="light">Light</button>' +
									'</div>' +
								'</div>' +
							'</section>' +
							'<section class="psn-card">' +
								'<h2 class="psn-h2">Sound</h2>' +
								'<div class="psn-field psn-field-row">' +
									'<label class="psn-check"><input type="checkbox" id="psn-mute"> <span>Mute all sound</span></label>' +
								'</div>' +
								'<div class="psn-field">' +
									'<div class="psn-field-label"><span>Music volume</span><output id="psn-music-out" class="psn-output">50%</output></div>' +
									'<input type="range" id="psn-music" class="psn-range" min="0" max="100" step="1" value="50">' +
								'</div>' +
								'<div class="psn-field">' +
									'<div class="psn-field-label"><span>Effects volume</span><output id="psn-effects-out" class="psn-output">50%</output></div>' +
									'<input type="range" id="psn-effects" class="psn-range" min="0" max="100" step="1" value="50">' +
								'</div>' +
								'<div class="psn-actions">' +
									'<button type="button" class="psn-btn" id="psn-open-sound">Open full sound panel</button>' +
								'</div>' +
							'</section>' +
							'<section class="psn-card">' +
								'<h2 class="psn-h2">Battle</h2>' +
								'<p class="psn-muted">Drag the bar at the top of the moves and switch panel to resize it. Your size is remembered.</p>' +
								'<div class="psn-actions">' +
									'<button type="button" class="psn-btn" id="psn-reset-bar">Reset battle bar size</button>' +
								'</div>' +
							'</section>' +
							'<section class="psn-card">' +
								'<h2 class="psn-h2">About</h2>' +
								'<dl class="psn-about" id="psn-about"></dl>' +
							'</section>' +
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

		var mute = root.querySelector('#psn-mute');
		mute.addEventListener('change', function () {
			setPref('mute', !!mute.checked);
			refreshSettings();
		});
		bindRange('#psn-music', 'musicvolume', '#psn-music-out');
		bindRange('#psn-effects', 'effectvolume', '#psn-effects-out');

		root.querySelector('#psn-open-sound').addEventListener('click', function () {
			closeOverlay();
			if (window.PS && typeof PS.join === 'function') PS.join('volume');
		});
		root.querySelector('#psn-reset-bar').addEventListener('click', function () {
			api.resetBattleBar();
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
		}
	}

	function openOverlay(tab, query) {
		ensureRoot();
		state.open = true;
		root.removeAttribute('hidden');
		document.body.classList.add('psn-overlay-open');
		positionBarHandle();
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

	function refreshSettings() {
		if (!root) return;
		var p = prefs();
		var theme = (p && p.theme === 'light') ? 'light' : 'dark';
		var themeBtns = root.querySelectorAll('[data-psn-theme]');
		for (var i = 0; i < themeBtns.length; i++) {
			themeBtns[i].classList.toggle('is-active', themeBtns[i].getAttribute('data-psn-theme') === theme);
		}
		var mute = root.querySelector('#psn-mute');
		if (mute) mute.checked = !!(p && p.mute);
		var music = root.querySelector('#psn-music');
		var effects = root.querySelector('#psn-effects');
		var musicOut = root.querySelector('#psn-music-out');
		var effectsOut = root.querySelector('#psn-effects-out');
		var mv = p && typeof p.musicvolume === 'number' ? p.musicvolume : 50;
		var ev = p && typeof p.effectvolume === 'number' ? p.effectvolume : 50;
		if (music) music.value = String(mv);
		if (effects) effects.value = String(ev);
		if (musicOut) musicOut.textContent = mv + '%';
		if (effectsOut) effectsOut.textContent = ev + '%';
		if (music) music.disabled = !!(p && p.mute);
		if (effects) effects.disabled = !!(p && p.mute);

		var about = root.querySelector('#psn-about');
		if (about) {
			var info = nativeInfo();
			var rows = [
				['Version', info.version || '0.2.0'],
				['Mode', info.portable ? 'Portable (settings saved next to the exe)' : 'Installed (settings in AppData)'],
				['Platform', info.platform || 'web'],
				['Source code', 'github.com/doomAWL2/PokemonShowdownNative'],
			];
			about.innerHTML = rows.map(function (r) {
				return '<div class="psn-about-row"><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>';
			}).join('');
		}
	}

	function setTheme(theme) {
		if (theme !== 'dark' && theme !== 'light') return;
		setPref('theme', theme);
		invoke('set_theme', { theme: theme });
		refreshSettings();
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
			return;
		}
		if (!dock) {
			dock = document.createElement('div');
			dock.id = 'psn-dock';
			dock.className = 'psn-dock';
			dock.innerHTML =
				'<button type="button" class="psn-dock-btn" data-psn-open="dex" title="Pokédex">' + ICON_DEX + '<span>Dex</span></button>' +
				'<button type="button" class="psn-dock-btn" data-psn-open="types" title="Type chart">' + ICON_TYPES + '<span>Types</span></button>' +
				'<button type="button" class="psn-dock-btn" data-psn-open="settings" title="Settings">' + ICON_SETTINGS + '<span>Settings</span></button>';
			dock.addEventListener('click', function (ev) {
				var btn = ev.target && ev.target.closest ? ev.target.closest('[data-psn-open]') : null;
				if (!btn) return;
				ev.preventDefault();
				ev.stopPropagation();
				var tab = btn.getAttribute('data-psn-open');
				if (tab === 'dex') api.openDex();
				else if (tab === 'types') api.openTypes();
				else api.openSettings();
			});
		}
		dock.classList.toggle('psn-dock-vertical', header.classList.contains('header-vertical'));
		header.appendChild(dock);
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
		openSettings: function () { openOverlay('settings'); },
		open: function (tab) { openOverlay(tab || 'dex'); },
		close: closeOverlay,
		resetBattleBar: resetBattleBar,
		refreshBattleBars: scanBattleBars,
	};
	window.PSNativeUI = api;
})();
