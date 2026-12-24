// Pokémon Showdown! native battle UI (v2.0.0).
// ----------------------------------------------------------------
// Turns the battle room into a fullscreen battle screen that fills the
// window:
//   - the stage is scaled to cover the whole window (no black bars). The app
//     sidebar becomes a small button that opens the rooms/menu drawer over
//     the battle, and the battle chat column is gone (the battle log opens
//     in a drawer instead);
//   - the HP bars, team pokéball rows and trainer names are a window-space
//     HUD (scripts/native-ui.css): flat, dark, angular panels like the
//     classic native battle UI. Opponent on the top right, player on the
//     bottom left. Doubles: one HP panel per active Pokémon, stacked;
//   - the move menu (Showdown's overlay controls) is restyled to look like
//     the classic command deck: flat type-coloured move tiles, gimmick
//     buttons (Dynamax, Mega, Z, Tera, ...), the Switch list. Everything
//     else (replay command deck, skip button, "what will X do?") is hidden;
//   - hovering a pokéball shows the Pokémon in it (when revealed) with its
//     HP, status and types; hovering a trainer name shows the trainer avatar;
//   - Pokémon without a 3D model (and 2D sprites when 3D sprites are off)
//     are shifted to the same slots as the 3D models so old GIF sprites keep
//     working in the new layout.
// The battle layout itself comes from Showdown's own layout function
// (PS.chooseBattleLayout), which is wrapped here in fullscreen mode so the
// stage covers the whole window. Everything is progressive: if an element
// is missing, nothing breaks.
(function () {
	'use strict';

	var SETTINGS_KEY = 'psn_native_settings';
	var SPRITE_BASE = 'https://play.pokemonshowdown.com/sprites/';
	var TICK_MS = 140;
	// Stage layout pixels of the 640x360 battle stage (same as native-3d.js).
	var GIF_NEAR_X = 218;
	var GIF_FAR_X = 438;
	var GIF_NEAR_Y = 279;
	var GIF_FAR_Y = 196;
	var GIF_SLOT_STEP = 108; // doubles: distance between partners (native-3d.js FULL_SLOT_STEP)

	var ICON_MENU = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2.5 4.5h13M2.5 9h13M2.5 13.5h13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
	var ICON_LOG = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3.5 3.5h11v11h-11z" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6 6.6h6M6 9h6M6 11.4h4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

	var TYPE_COLORS = {
		normal: '#9fa19f', fighting: '#ff8000', flying: '#81b9ef', poison: '#9141cb',
		ground: '#915121', rock: '#afa981', bug: '#91a119', ghost: '#704170',
		steel: '#60a1b8', fire: '#e62829', water: '#2980ef', grass: '#3fa129',
		electric: '#fac000', psychic: '#ef4179', ice: '#3dcef3', dragon: '#5060e1',
		dark: '#624d4e', fairy: '#ef70ef', stellar: '#40b5a5', typeless: '#888888',
	};
	var STATUS_LABEL = {
		brn: 'Burned', par: 'Paralyzed', psn: 'Poisoned', tox: 'Badly poisoned',
		slp: 'Asleep', frz: 'Frozen', fnt: 'Fainted',
	};

	var started = false;
	var activeRoom = null;
	var chrome = null;
	var drawerOpen = false;
	var logOpen = false;
	var hover = { el: null, kind: '' };

	function esc(text) {
		return String(text == null ? '' : text).replace(/[&<>"']/g, function (c) {
			return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;';
		});
	}

	function fullMode() {
		return !!(document.body && document.body.classList.contains('psn-battle-full'));
	}

	/* ------------------------------------------------------------------ */
	/* Settings                                                            */
	/* ------------------------------------------------------------------ */

	function settingOn() {
		try {
			if (window.PSNativeUI && typeof window.PSNativeUI.getSetting === 'function') {
				var v = window.PSNativeUI.getSetting('battleFullscreen');
				if (v !== undefined && v !== null) return !!v;
			}
		} catch (e) {}
		try {
			var info = (window.__PSNATIVE__ && window.__PSNATIVE__.settings) || null;
			if (info && info.battleFullscreen !== undefined) return !!info.battleFullscreen;
			var raw = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || 'null');
			if (raw && raw.battleFullscreen !== undefined) return !!raw.battleFullscreen;
		} catch (e) {}
		return true;
	}

	/* ------------------------------------------------------------------ */
	/* Showdown layout: full-window stage in fullscreen battle mode        */
	/* ------------------------------------------------------------------ */

	function patchPS() {
		if (!window.PS || typeof PS.chooseBattleLayout !== 'function' || PS.chooseBattleLayout.__psnBattle) return;
		var orig = PS.chooseBattleLayout;
		var patched = function (width, height, pref) {
			if (fullMode()) {
				var vw = document.documentElement.clientWidth || window.innerWidth || 1280;
				var vh = document.documentElement.clientHeight || window.innerHeight || 720;
				// Cover the window: the stage is never smaller than the window,
				// so there are no black bars. The 640x360 stage keeps its aspect,
				// the middle slots and the arena stay in view.
				var scale = Math.max(vw / 640, vh / 360);
				if (!(scale > 0.2)) scale = 0.2;
				return {
					layout: 'side-by-side',
					battleHeight: Math.round(360 * scale),
					battleWidth: Math.round(640 * scale),
					overlayControls: true,
				};
			}
			return orig.apply(this, arguments);
		};
		patched.__psnBattle = true;
		PS.chooseBattleLayout = patched;
	}

	// Ask the client and every battle panel to lay themselves out again.
	function relayout() {
		if (!window.PS) return;
		try { if (typeof PS.updateLayout === 'function') PS.updateLayout(); } catch (e) {}
		var rooms = document.querySelectorAll('.ps-room[id^="room-battle-"]');
		for (var i = 0; i < rooms.length; i++) {
			var ro = PS.rooms && PS.rooms[rooms[i].id.slice(5)];
			var b = ro && ro.battle;
			if (b && typeof b.subscription === 'function') {
				try { b.subscription('turn'); } catch (e) {}
			}
		}
	}

	function activeBattleRoom() {
		var rooms = document.querySelectorAll('.ps-room[id^="room-battle-"]');
		for (var i = 0; i < rooms.length; i++) {
			var el = rooms[i];
			if (el.style.display === 'none') continue;
			if (!el.getClientRects().length) continue;
			return el;
		}
		return null;
	}

	function roomBattle(room) {
		try {
			if (!room || !window.PS || !PS.rooms) return null;
			var ro = PS.rooms[room.id.slice(5)];
			return ro && ro.battle ? ro.battle : null;
		} catch (e) { return null; }
	}

	function activeBattle() {
		return roomBattle(activeRoom || document.querySelector('.ps-room.psn-battle-active'));
	}

	/* ------------------------------------------------------------------ */
	/* Chrome: menu / log buttons, backdrop, hover popup, HUD              */
	/* ------------------------------------------------------------------ */

	function ensureChrome() {
		if (chrome && chrome.root && chrome.root.parentNode) return chrome;
		if (!document.body) return null;
		var root = document.createElement('div');
		root.id = 'psn-battle-buttons';
		root.innerHTML =
			'<button type="button" class="psn-bb" id="psn-bb-menu" title="Rooms and menu (Esc)" aria-label="Open rooms and menu">' + ICON_MENU + '</button>' +
			'<button type="button" class="psn-bb" id="psn-bb-log" title="Battle log" aria-label="Open battle log">' + ICON_LOG + '</button>';
		document.body.appendChild(root);
		var backdrop = document.createElement('div');
		backdrop.id = 'psn-battle-backdrop';
		backdrop.className = 'psn-battle-backdrop';
		document.body.appendChild(backdrop);
		var pop = document.createElement('div');
		pop.id = 'psn-battle-pop';
		pop.className = 'psn-bpop';
		pop.setAttribute('aria-hidden', 'true');
		document.body.appendChild(pop);
		var hud = document.createElement('div');
		hud.id = 'psn-hud';
		hud.innerHTML =
			'<div class="psn-hud-top is-empty" id="psn-hud-top">' +
				'<span class="psn-hud-turn" id="psn-hud-turn"></span>' +
				'<span class="psn-hud-msg" id="psn-hud-msg"></span>' +
			'</div>' +
			'<div class="psn-hud-side psn-hud-near" id="psn-hud-near"></div>' +
			'<div class="psn-hud-side psn-hud-far" id="psn-hud-far"></div>';
		document.body.appendChild(hud);
		root.querySelector('#psn-bb-menu').addEventListener('click', function (ev) {
			ev.preventDefault();
			toggleDrawer('drawer');
		});
		root.querySelector('#psn-bb-log').addEventListener('click', function (ev) {
			ev.preventDefault();
			toggleDrawer('log');
		});
		backdrop.addEventListener('mousedown', function () {
			closeDrawers();
		});
		chrome = {
			root: root, backdrop: backdrop, pop: pop, hud: hud,
			near: hud.querySelector('#psn-hud-near'),
			far: hud.querySelector('#psn-hud-far'),
			top: hud.querySelector('#psn-hud-top'),
			turn: hud.querySelector('#psn-hud-turn'),
			msg: hud.querySelector('#psn-hud-msg'),
			sig: { near: '', far: '', turn: '', msg: '' },
		};
		return chrome;
	}

	function setDrawers() {
		if (!document.body) return;
		document.body.classList.toggle('psn-drawer-open', drawerOpen);
		document.body.classList.toggle('psn-log-open', logOpen);
		hidePop();
	}

	function toggleDrawer(kind) {
		if (kind === 'drawer') {
			drawerOpen = !drawerOpen;
			logOpen = false;
		} else {
			logOpen = !logOpen;
			drawerOpen = false;
		}
		setDrawers();
	}

	function closeDrawers() {
		if (!drawerOpen && !logOpen) return;
		drawerOpen = false;
		logOpen = false;
		setDrawers();
	}

	function hidePop() {
		if (!chrome) return;
		chrome.pop.className = 'psn-bpop';
		chrome.pop.setAttribute('aria-hidden', 'true');
		hover.el = null;
		hover.kind = '';
	}

	function showPop(html, anchor, kind) {
		var c = ensureChrome();
		if (!c || !html || !anchor) {
			hidePop();
			return;
		}
		hover.el = anchor;
		hover.kind = kind;
		var pop = c.pop;
		pop.innerHTML = html;
		pop.className = 'psn-bpop is-on' + (kind === 'trainer' ? ' psn-bpop-av' : '');
		pop.setAttribute('aria-hidden', 'false');
		pop.style.visibility = 'hidden';
		pop.style.left = '0px';
		pop.style.top = '0px';
		var pr = pop.getBoundingClientRect();
		var r = anchor.getBoundingClientRect();
		var vw = window.innerWidth, vh = window.innerHeight, gap = 10;
		var left = r.left + r.width / 2 - pr.width / 2;
		left = Math.max(gap, Math.min(vw - pr.width - gap, left));
		var above = r.top > vh * 0.62;
		var top = above ? r.top - pr.height - gap : r.bottom + gap;
		if (top < gap) top = Math.min(vh - pr.height - gap, r.bottom + gap);
		if (top + pr.height > vh - gap) top = Math.max(gap, vh - pr.height - gap);
		pop.style.left = Math.round(left) + 'px';
		pop.style.top = Math.round(top) + 'px';
		pop.style.visibility = 'visible';
	}

	/* ------------------------------------------------------------------ */
	/* Hover cards: team pokéballs and trainer names                       */
	/* ------------------------------------------------------------------ */

	function dexOf(battle) {
		try {
			if (battle && battle.dex && battle.dex.species) return battle.dex;
			if (battle && battle.format && window.Dex) return window.Dex;
		} catch (e) {}
		try { if (window.Dex && window.Dex.species) return window.Dex; } catch (e) {}
		return null;
	}

	function typeTag(type) {
		var name = String(type || '');
		var color = TYPE_COLORS[name.toLowerCase()] || '#77808c';
		return '<span class="psn-bpop-tag" style="--t:' + color + '">' + esc(name) + '</span>';
	}

	function teamCardHtml(tile) {
		var tip = tile.getAttribute('data-psn-tip') || '';
		// Showdown adds a suffix for Illusion (pokemon|0|0|illusion).
		var m = /^pokemon\|(\d+)\|(\d+)(?:\|.*)?$/.exec(tip);
		if (!m) {
			return '<div class="psn-bpop-head">' +
				'<span class="psn-bpop-ball" aria-hidden="true"></span>' +
				'<div class="psn-bpop-title"><div class="psn-bpop-name">Unrevealed Pok&eacute;mon</div>' +
				'<div class="psn-bpop-sub">Not revealed yet</div></div>' +
				'</div>';
		}
		var battle = activeBattle();
		if (!battle) return '';
		var side = battle.sides && battle.sides[+m[1]];
		var poke = side && side.pokemon && side.pokemon[+m[2]];
		if (!poke) return '';
		var dex = dexOf(battle);
		var forme = String(poke.speciesForme || poke.name || 'Pokémon').replace(/^[A-Z]:\s*/, '');
		var species = dex ? dex.species.get(forme) : null;
		var name = (species && species.name) || forme;
		var id = (species && species.id) || forme.toLowerCase().replace(/[^a-z0-9]/g, '');
		var types = (species && species.types) || [];
		var hp = typeof poke.hp === 'number' ? poke.hp : null;
		var maxhp = poke.maxhp || 0;
		var pct = (hp !== null && maxhp) ? Math.max(0, Math.min(100, Math.round(hp * 100 / maxhp))) : 0;
		var fainted = !!poke.fainted || (hp !== null && hp <= 0);
		var active = false;
		try { active = (side.active || []).indexOf(poke) >= 0; } catch (e) {}
		var status = poke.status ? String(poke.status).toLowerCase() : '';
		var statusLabel = STATUS_LABEL[status] || (status ? status.toUpperCase() : '');
		var color = pct > 50 ? '#3ec463' : pct > 20 ? '#e6b52c' : '#e8524a';
		var sub = [];
		if (poke.level) sub.push('Lv.' + poke.level);
		if (active && !fainted) sub.push('On field');
		if (fainted) sub.push('Fainted');
		var sex = poke.gender === 'M' ? ' <i class="psn-sex is-m">\u2642</i>' : poke.gender === 'F' ? ' <i class="psn-sex is-f">\u2640</i>' : '';
		var html = '<div class="psn-bpop-head">' +
			'<img class="psn-bpop-sprite" alt="" src="' + SPRITE_BASE + 'ani/' + esc(id) + '.gif" onerror="this.onerror=null;this.src=\'' + SPRITE_BASE + 'gen5/' + esc(id) + '.png\';this.classList.add(\'is-static\')">' +
			'<div class="psn-bpop-title"><div class="psn-bpop-name">' + esc(name) + sex + '</div>' +
			(sub.length ? '<div class="psn-bpop-sub">' + esc(sub.join(' \u00b7 ')) + '</div>' : '') +
			(types.length ? '<div class="psn-bpop-types">' + types.map(typeTag).join('') + '</div>' : '') +
			'</div></div>' +
			'<div class="psn-bpop-hprow"><div class="psn-bpop-bar"><span style="width:' + pct + '%;background:' + color + '"></span></div>' +
			'<div class="psn-bpop-hptext">' + (hp !== null && maxhp ? esc(hp + ' / ' + maxhp) + ' <small>' + pct + '%</small>' : (fainted ? 'Fainted' : '')) + '</div></div>';
		if (status) html += '<div class="psn-bpop-row"><span>Status</span><b class="psn-bpop-status is-' + esc(status) + '">' + esc(statusLabel) + '</b></div>';
		if (poke.item && !fainted) html += '<div class="psn-bpop-row"><span>Item</span><b>' + esc(poke.item) + '</b></div>';
		return html;
	}

	function trainerCardHtml(chip) {
		var name = chip.getAttribute('data-name') || (chip.textContent || '').trim() || 'Trainer';
		var left = chip.getAttribute('data-side') !== '1';
		var url = '';
		var room = activeRoom;
		if (room) {
			var sp = room.querySelector((left ? '.leftbar' : '.rightbar') + ' .trainersprite');
			if (sp) {
				var bg = '';
				try { bg = window.getComputedStyle(sp).backgroundImage || ''; } catch (e) {}
				if (!bg && sp.style) bg = sp.style.backgroundImage || '';
				var mm = /url\(["']?([^"')]+)["']?\)/.exec(bg || '');
				if (mm && mm[1] && mm[1].indexOf('about:blank') < 0) url = mm[1];
			}
		}
		var sub;
		try {
			var battle = activeBattle();
			var side = battle && battle.sides && battle.sides[left ? 0 : 1];
			sub = side && side.n ? side.n + ' Pok\u00e9mon' : '';
			if (left) sub = 'You' + (sub ? ' \u00b7 ' + sub : '');
		} catch (e) { sub = left ? 'You' : 'Opponent'; }
		return '<div class="psn-bpop-head psn-bpop-trainer">' +
			(url ? '<img class="psn-bpop-avatar" alt="" src="' + esc(url) + '">' : '') +
			'<div class="psn-bpop-title"><div class="psn-bpop-name">' + esc(name) + '</div>' +
			'<div class="psn-bpop-sub">' + esc(sub || (left ? 'You' : 'Opponent')) + '</div></div>' +
			'</div>';
	}

	function onOver(ev) {
		if (!fullMode()) return;
		var t = ev.target;
		if (!t || !t.closest) return;
		if (t.closest('#psn-battle-buttons, #psn-battle-pop, #psn-battle-backdrop')) return;
		var ball = t.closest('#psn-hud .psn-hud-ball');
		if (ball) {
			if (hover.el === ball) return;
			var html = teamCardHtml(ball);
			if (html) showPop(html, ball, 'team');
			return;
		}
		var chip = t.closest('#psn-hud .psn-hud-trainer');
		if (chip) {
			if (hover.el === chip) return;
			var h2 = trainerCardHtml(chip);
			if (h2) showPop(h2, chip, 'trainer');
			return;
		}
		if (hover.el && hover.el.contains && hover.el.contains(t)) return;
		if (hover.el) hidePop();
	}

	function onOut(ev) {
		if (!hover.el) return;
		var rel = ev.relatedTarget;
		if (rel && hover.el.contains && hover.el.contains(rel)) return;
		if (rel && rel.closest && rel.closest('#psn-hud .psn-hud-ball, #psn-hud .psn-hud-trainer')) return;
		hidePop();
	}

	document.addEventListener('mouseover', onOver, true);
	document.addEventListener('mouseout', onOut, true);
	document.addEventListener('mousedown', function () { if (hover.el) hidePop(); }, true);
	window.addEventListener('blur', function () { hidePop(); });
	window.addEventListener('resize', function () { if (hover.el) hidePop(); }, true);

	/* ------------------------------------------------------------------ */
	/* HUD: HP panels, team pokéballs, trainer names, turn / message       */
	/* ------------------------------------------------------------------ */

	function spacedText(el) {
		if (!el) return '';
		var out = [];
		(function walk(n) {
			for (var c = n.firstChild; c; c = c.nextSibling) {
				if (c.nodeType === 3) {
					var t = c.nodeValue.replace(/\s+/g, ' ').trim();
					if (t) out.push(t);
				} else if (c.nodeType === 1) {
					walk(c);
				}
			}
		})(el);
		return out.join(' ').replace(/\s+/g, ' ').replace(/\s+([!?.,:;])/g, '$1').replace(/\(\s+/g, '(').trim();
	}

	function hpPanelHtml(poke, side) {
		var hp = typeof poke.hp === 'number' ? poke.hp : 0;
		var max = poke.maxhp || 0;
		var pct = max ? Math.max(0, Math.min(100, Math.round(hp * 100 / max))) : 0;
		var cls = pct > 50 ? 'is-green' : pct > 20 ? 'is-yellow' : 'is-red';
		var status = poke.status ? String(poke.status).toLowerCase() : '';
		var name = poke.name || poke.speciesForme || '';
		var sex = poke.gender === 'M' ? '<i class="psn-hp-sex is-m">\u2642</i>' : poke.gender === 'F' ? '<i class="psn-hp-sex is-f">\u2640</i>' : '';
		var lv = poke.level ? '<span class="psn-hp-lv">Lv.' + esc(poke.level) + '</span>' : '';
		return '<div class="psn-hp ' + (side === 'near' ? 'is-near' : 'is-far') + '">' +
			'<div class="psn-hp-head"><span class="psn-hp-name">' + esc(name) + '</span>' + sex + lv + '</div>' +
			'<div class="psn-hp-bar ' + cls + '"><span style="width:' + pct + '%"></span></div>' +
			'<div class="psn-hp-foot"><span class="psn-hp-num">' + esc(hp) + '/' + esc(max) + '</span>' +
			(status ? '<span class="psn-hp-stat is-' + esc(status) + '">' + esc(status.toUpperCase()) + '</span>' : '') +
			'</div></div>';
	}

	function ballHtml(ic) {
		var tip = ic.getAttribute('data-tooltip') || '';
		var cs = null;
		try { cs = window.getComputedStyle(ic); } catch (e) {}
		var bgImg = cs ? (cs.backgroundImage || '') : '';
		var bgPos = cs ? (cs.backgroundPosition || '') : '';
		var known = !!tip;
		var unk = !known && /pokeball/.test(bgImg);
		if (!known && !unk) return '';
		if (unk) return '<span class="psn-hud-ball is-unk"></span>';
		return '<span class="psn-hud-ball" data-psn-tip="' + esc(tip) + '" style="background-image:' + esc(bgImg) + ';background-position:' + esc(bgPos) + '"></span>';
	}

	function sideHudHtml(inner, sideSel, battle, sideIdx, sideKind) {
		var panels = '';
		var side = battle ? (sideKind === 'near' ? (battle.nearSide || battle.sides[sideIdx]) : (battle.farSide || battle.sides[sideIdx])) : null;
		var actives = (side && side.active) || [];
		for (var i = 0; i < actives.length; i++) {
			var p = actives[i];
			if (!p) continue;
			var max = p.maxhp || 0;
			var hp = typeof p.hp === 'number' ? p.hp : 0;
			if (p.fainted || (max > 0 && hp <= 0)) continue;
			panels += hpPanelHtml(p, sideKind);
		}
		var trainerEl = inner.querySelector(sideSel + ' .trainer > strong');
		var name = trainerEl ? (trainerEl.textContent || '').trim() : ((side && side.name) || (sideKind === 'near' ? 'You' : 'Opponent'));
		name = name.replace(/\s*\([^)]*\)\s*$/, '') || name;
		var balls = '';
		var icons = inner.querySelectorAll(sideSel + ' .teamicons .picon');
		for (var k = 0; k < icons.length; k++) balls += ballHtml(icons[k]);
		var chip = '<button type="button" class="psn-hud-trainer" data-side="' + sideIdx + '" data-name="' + esc(name) + '">' + esc(name) + '</button>';
		var team = sideKind === 'near'
			? chip + (balls ? '<div class="psn-hud-balls">' + balls + '</div>' : '')
			: (balls ? '<div class="psn-hud-balls">' + balls + '</div>' : '') + chip;
		return { sig: panels + '|' + team, html: '<div class="psn-hud-mons">' + panels + '</div><div class="psn-hud-team">' + team + '</div>' };
	}

	function setHtml(c, key, el, sig, html) {
		if (c.sig[key] === sig) return;
		c.sig[key] = sig;
		el.innerHTML = html;
	}

	function syncHud(room, inner, battle) {
		var c = chrome;
		if (!c) return;
		var near = sideHudHtml(inner, '.leftbar', battle, 0, 'near');
		var far = sideHudHtml(inner, '.rightbar', battle, 1, 'far');
		setHtml(c, 'near', c.near, near.sig, near.html);
		setHtml(c, 'far', c.far, far.sig, far.html);
		// Turn + weather + message strip.
		var turnEl = inner.querySelector('.turn');
		var wxEl = inner.querySelector('.weather');
		var msgEl = inner.querySelector('.messagebar');
		var turnTxt = turnEl ? (turnEl.textContent || '').trim() : '';
		var wxTxt = wxEl ? (wxEl.textContent || '').replace(/\s+/g, ' ').trim() : '';
		var msgTxt = spacedText(msgEl);
		var chipTxt = [turnTxt, wxTxt].filter(Boolean).join(' \u00b7 ');
		if (c.sig.turn !== chipTxt) {
			c.sig.turn = chipTxt;
			c.turn.textContent = chipTxt;
		}
		if (c.sig.msg !== msgTxt) {
			c.sig.msg = msgTxt;
			c.msg.textContent = msgTxt;
		}
		c.top.classList.toggle('is-empty', !chipTxt && !msgTxt);
		// Only show the move menu panel when it has a move, switch or target list.
		var oc = room.querySelector('.overlay-controls');
		var deckOn = !!(oc && oc.querySelector('.overlay-controls-list .move-button, .movemenu .movebutton, .switchmenu button, .targetcontrols .button, .teamcontrols .button'));
		if (room.classList.contains('psn-battle-deck-on') !== deckOn) room.classList.toggle('psn-battle-deck-on', deckOn);
		// After the battle Showdown adds Rematch / Home buttons to the replay
		// deck; show only that small bar, never the replay controls.
		var ended = !!(battle && battle.ended) && !!(room.querySelector('.battle-controls [data-cmd="/rematch"], .battle-controls [data-cmd="/playagain"], .battle-controls [data-cmd="/challenge"]'));
		if (room.classList.contains('psn-battle-ended') !== ended) room.classList.toggle('psn-battle-ended', ended);
	}

	/* ------------------------------------------------------------------ */
	/* Battle room sync                                                    */
	/* ------------------------------------------------------------------ */

	// 2D sprite fallback (Pokémon without a 3D model, or 3D sprites off):
	// stand the GIF on the near / far ground line of the fullscreen stage, in
	// the near / far slot (same numbers as native-3d.js). The sprite's own
	// base position is latched so Showdown move animations (which move left /
	// top) still play around the slot; a lasting move (doubles slot change)
	// is followed after two seconds.
	function syncSprites(inner) {
		var imgs = inner.querySelectorAll('img[src*="/sprites/"]');
		var full = fullMode();
		var nearRe = /(ani-back|gen5-back|back-shiny|trainers-back)/i;
		var nNear = 0, nFar = 0;
		for (var c = 0; c < imgs.length; c++) {
			if (nearRe.test(imgs[c].getAttribute('src') || '')) nNear++; else nFar++;
		}
		var seenNear = 0, seenFar = 0;
		for (var i = 0; i < imgs.length; i++) {
			var img = imgs[i];
			var src = img.getAttribute('src') || '';
			var near = nearRe.test(src);
			var sideCount = near ? nNear : nFar;
			var slotIdx = near ? seenNear++ : seenFar++;
			var want = near ? 'psn-2d-near' : 'psn-2d-far';
			if (!img.classList.contains(want)) {
				img.classList.remove('psn-2d-near');
				img.classList.remove('psn-2d-far');
				img.classList.add(want);
			}
			if (!full) {
				if (img.style.transform) img.style.transform = '';
				img.__psn2d = null;
				continue;
			}
			var ow = img.offsetWidth, oh = img.offsetHeight;
			if (!ow || !oh) continue;
			var bcx = img.offsetLeft + ow / 2;
			var bbot = img.offsetTop + oh;
			var base = img.__psn2d;
			if (!base) {
				base = img.__psn2d = { cx: bcx, bot: bbot, moveAt: 0 };
			} else if (Math.abs(bcx - base.cx) > 24 || Math.abs(bbot - base.bot) > 24) {
				if (!base.moveAt) base.moveAt = Date.now();
				else if (Date.now() - base.moveAt > 2000) { base.cx = bcx; base.bot = bbot; base.moveAt = 0; }
			} else if (base.moveAt) {
				base.moveAt = 0;
			}
			// Doubles / FFA: partners stand side by side (Showdown stacks their
			// 2D sprites), and big GIFs are shrunk to the 3D model size so they
			// do not hide each other.
			var slotX = (near ? GIF_NEAR_X : GIF_FAR_X) + (slotIdx - (sideCount - 1) / 2) * GIF_SLOT_STEP;
			var dx = slotX - base.cx;
			var dy = (near ? GIF_NEAR_Y : GIF_FAR_Y) - base.bot;
			var maxH = (near ? (sideCount > 1 ? 0.40 : 0.46) : (sideCount > 1 ? 0.31 : 0.36)) * 360;
			var maxW = (near ? (sideCount > 1 ? 0.44 : 0.56) : (sideCount > 1 ? 0.30 : 0.40)) * 360;
			var k = Math.min(1, maxH / oh, maxW / ow);
			var kTxt = k < 0.995 ? ' scale(' + Math.round(k * 1000) / 1000 + ')' : '';
			var tf = 'translate(' + Math.round(dx) + 'px,' + Math.round(dy) + 'px)' + kTxt;
			if (img.style.transform !== tf) img.style.transform = tf;
		}
	}

	// Show the move list right away (like the games) when a new turn starts.
	// This runs once per request, so the player can still open the Switch tab
	// or a target picker without the loop switching them back.
	function syncOverlay(room, ro) {
		if (!ro || !ro.request || ro.overlayActive) return;
		if (ro.request === ro.__psnAutoReq) return;
		if (ro.request.requestType !== 'move') return;
		if (ro.battle && ro.battle.ended) return;
		if (ro.choices && typeof ro.choices.isDone === 'function' && ro.choices.isDone()) return;
		var oc = room.querySelector('.overlay-controls');
		if (!oc) return;
		// Wait until the move tabs are on screen (the controls show a Skip
		// button while a move animation plays).
		var btn = oc.querySelector('.overlay-controls-list .move-button');
		if (!btn) return;
		if (btn.classList.contains('cur')) {
			ro.__psnAutoReq = ro.request;
			return;
		}
		if (btn.classList.contains('disabled') || btn.hasAttribute('disabled')) return;
		ro.__psnAutoReq = ro.request;
		try { btn.click(); } catch (e) {}
	}

	function syncRoom(room) {
		var inner = room.querySelector('.innerbattle');
		if (!inner) return;
		syncSprites(inner);
		var ro = window.PS && PS.rooms && PS.rooms[room.id.slice(5)];
		var battle = ro && ro.battle;
		syncHud(room, inner, battle);
		syncOverlay(room, ro);
	}

	/* ------------------------------------------------------------------ */
	/* Main loop                                                           */
	/* ------------------------------------------------------------------ */

	function evaluate() {
		patchPS();
		var body = document.body;
		if (!body) return;
		var room = activeBattleRoom();
		if (room !== activeRoom) {
			if (activeRoom) activeRoom.classList.remove('psn-battle-active', 'psn-battle-deck-on', 'psn-battle-ended');
			activeRoom = room;
			if (room) room.classList.add('psn-battle-active');
			if (chrome) chrome.sig = { near: '', far: '', turn: '', msg: '' };
		}
		var want = !!room && settingOn();
		var on = body.classList.contains('psn-battle-full');
		if (on !== want) {
			body.classList.toggle('psn-battle-full', want);
			if (!want) closeDrawers();
			ensureChrome();
			relayout();
		}
		if (want && room) {
			ensureChrome();
			syncRoom(room);
		}
	}

	function tick() {
		try {
			evaluate();
		} catch (e) {}
	}

	function onKey(ev) {
		if (ev.key === 'Escape' && (drawerOpen || logOpen)) {
			closeDrawers();
		}
	}

	function start() {
		if (started) return;
		started = true;
		document.addEventListener('keydown', onKey, true);
		window.addEventListener('psn-native-settings', function () {
			hidePop();
			evaluate();
		});
		// window resizes: the stage scale is computed from the window size, so
		// ask the battle panel to lay out again.
		var resizeTimer = 0;
		window.addEventListener('resize', function () {
			if (!fullMode()) return;
			clearTimeout(resizeTimer);
			resizeTimer = setTimeout(function () {
				if (fullMode()) relayout();
			}, 60);
		});
		evaluate();
		setInterval(tick, TICK_MS);
	}

	window.PSNativeBattle = {
		refresh: function () { try { evaluate(); } catch (e) {} },
		closeDrawers: closeDrawers,
	};

	if (document.body) start();
	else document.addEventListener('DOMContentLoaded', start);
})();
