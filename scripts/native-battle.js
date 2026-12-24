// Pokémon Showdown! native battle UI (v2.0.0).
// ----------------------------------------------------------------
// Turns the battle room into a fullscreen battle screen:
//   - the stage fills the window. The app sidebar becomes a small button
//     that opens the rooms/menu drawer over the battle, and the battle chat
//     column is gone (the battle log opens in a drawer instead);
//   - the HP bars become white plates in the corners of the field, the team
//     icons become pokéball rows above the plates, and the move buttons (and
//     the gimmick buttons Showdown offers for the format: Dynamax, Mega, Z,
//     Tera, ...) float over the bottom-right of the arena;
//   - hovering a pokéball shows the Pokémon in it (when revealed) with its
//     HP, status and types; hovering a trainer name shows the trainer avatar;
//   - Pokémon without a 3D model (and 2D sprites when 3D sprites are off)
//     are shifted to the same slots as the 3D models so old GIF sprites keep
//     working in the new layout.
// The battle layout itself comes from Showdown's own layout function
// (PS.chooseBattleLayout), which is wrapped here in fullscreen mode so the
// stage grows to fit the whole window. Everything is progressive: if an
// element is missing, nothing breaks.
(function () {
	'use strict';

	var SETTINGS_KEY = 'psn_native_settings';
	var SPRITE_BASE = 'https://play.pokemonshowdown.com/sprites/';
	var TICK_MS = 140;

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
	var lastHoverHide = 0;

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
				var scale = Math.min(vw / 640, vh / 360);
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

	/* ------------------------------------------------------------------ */
	/* Chrome: menu / log buttons, backdrop, hover popup                   */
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
		chrome = { root: root, backdrop: backdrop, pop: pop };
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

	function battleContext(el) {
		var room = el.closest && el.closest('.ps-room[id^="room-battle-"]');
		if (!room || !window.PS || !PS.rooms) return null;
		var ro = PS.rooms[room.id.slice(5)];
		return ro && ro.battle ? ro.battle : null;
	}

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

	function teamCardHtml(picon) {
		var tip = picon.getAttribute('data-psn-tip') || picon.getAttribute('data-tooltip') || '';
		// Showdown adds a suffix for Illusion (pokemon|0|0|illusion).
		var m = /^pokemon\|(\d+)\|(\d+)(?:\|.*)?$/.exec(tip);
		var bg = '';
		try { bg = window.getComputedStyle(picon).backgroundImage || ''; } catch (e) {}
		if (!m || /pokeball/.test(bg)) {
			return '<div class="psn-bpop-head">' +
				'<span class="psn-bpop-ball" aria-hidden="true"></span>' +
				'<div class="psn-bpop-title"><div class="psn-bpop-name">Unrevealed Pok&eacute;mon</div>' +
				'<div class="psn-bpop-sub">Not revealed yet</div></div>' +
				'</div>';
		}
		var battle = battleContext(picon);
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

	function trainerCardHtml(el) {
		var trainer = el.closest('.trainer');
		if (!trainer) return '';
		var name = (el.textContent || '').trim() || 'Trainer';
		var sp = trainer.querySelector('.trainersprite');
		var url = '';
		if (sp) {
			var bg = '';
			try { bg = window.getComputedStyle(sp).backgroundImage || ''; } catch (e) {}
			if (!bg && sp.style) bg = sp.style.backgroundImage || '';
			var mm = /url\(["']?([^"')]+)["']?\)/.exec(bg || '');
			if (mm && mm[1] && mm[1].indexOf('about:blank') < 0) url = mm[1];
		}
		var left = !!el.closest('.leftbar');
		var sub;
		try {
			var battle = battleContext(el);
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
		var picon = t.closest('.innerbattle .teamicons .picon');
		if (picon) {
			if (hover.el === picon) return;
			var html = teamCardHtml(picon);
			if (html) showPop(html, picon, 'team');
			return;
		}
		var strong = t.closest('.innerbattle .trainer > strong');
		if (strong) {
			if (hover.el === strong) return;
			var h2 = trainerCardHtml(strong);
			if (h2) showPop(h2, strong, 'trainer');
			return;
		}
		if (hover.el && hover.el.contains && hover.el.contains(t)) return;
		if (hover.el) hidePop();
	}

	function onOut(ev) {
		if (!hover.el) return;
		var rel = ev.relatedTarget;
		if (rel && hover.el.contains && hover.el.contains(rel)) return;
		if (rel && rel.closest && rel.closest('.innerbattle .teamicons .picon, .innerbattle .trainer > strong')) return;
		// pointer left the anchor: hide (next mouseover shows the next card)
		hidePop();
	}

	document.addEventListener('mouseover', onOver, true);
	document.addEventListener('mouseout', onOut, true);
	document.addEventListener('mousedown', function () { if (hover.el) hidePop(); }, true);
	window.addEventListener('blur', function () { hidePop(); });
	window.addEventListener('resize', function () { if (hover.el) hidePop(); }, true);

	/* ------------------------------------------------------------------ */
	/* Battle room sync                                                    */
	/* ------------------------------------------------------------------ */

	// 2D sprite fallback (Pokémon without a 3D model, or 3D sprites off):
	// stand the GIF on the near / far ground line of the fullscreen stage, in
	// the near (200) / far (470) slot. The sprite's own base position is
	// latched so Showdown move animations (which move left / top) still play
	// around the slot; a lasting move (doubles slot change) is followed after
	// two seconds.
	function syncSprites(inner) {
		var imgs = inner.querySelectorAll('img[src*="/sprites/"]');
		var full = fullMode();
		for (var i = 0; i < imgs.length; i++) {
			var img = imgs[i];
			var src = img.getAttribute('src') || '';
			var near = /(ani-back|gen5-back|back-shiny|trainers-back)/i.test(src);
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
			var dx = (near ? 200 : 470) - base.cx;
			var dy = (near ? 262 : 186) - base.bot;
			var tf = 'translate(' + Math.round(dx) + 'px,' + Math.round(dy) + 'px)';
			if (img.style.transform !== tf) img.style.transform = tf;
		}
	}

	function syncTeamIcons(inner) {
		var icons = inner.querySelectorAll('.teamicons .picon');
		for (var i = 0; i < icons.length; i++) {
			var ic = icons[i];
			if (!ic.classList.contains('psn-bpicon')) ic.classList.add('psn-bpicon');
			if (ic.hasAttribute('data-tooltip')) {
				ic.setAttribute('data-psn-tip', ic.getAttribute('data-tooltip'));
				ic.removeAttribute('data-tooltip');
			}
			if (ic.classList.contains('has-tooltip')) ic.classList.remove('has-tooltip');
			// No tooltip: the slot is unrevealed (Showdown draws a tiny ball
			// from its sheet) or empty (short team). Give it a clear pokéball
			// tile or hide it.
			var known = !!ic.getAttribute('data-psn-tip');
			var bg = '';
			try { bg = window.getComputedStyle(ic).backgroundImage || ''; } catch (e) {}
			var unk = !known && /pokeball/.test(bg);
			var off = !known && !unk;
			if (ic.classList.contains('psn-bpicon-unk') !== unk) ic.classList.toggle('psn-bpicon-unk', unk);
			if (ic.classList.contains('psn-bpicon-off') !== off) ic.classList.toggle('psn-bpicon-off', off);
		}
	}

	function syncPlates(inner, battle) {
		var bars = inner.querySelectorAll('.statbar');
		var nearIdx = 0, farIdx = 0;
		for (var i = 0; i < bars.length; i++) {
			var bar = bars[i];
			if (bar.style.display === 'none') continue;
			var isNear = bar.classList.contains('rstatbar');
			var idx = isNear ? nearIdx++ : farIdx++;
			var side = isNear ? battle.nearSide : battle.farSide;
			var poke = null;
			try { poke = side && side.active && side.active[idx] || null; } catch (e) {}
			var strong = bar.querySelector('strong');
			if (!strong || !poke) continue;
			// Drop Showdown's own gender glyph / icon and keep one styled chip
			// (♂ / ♀) between the name and the level.
			var kids = strong.childNodes;
			for (var k = kids.length - 1; k >= 0; k--) {
				var node = kids[k];
				if (node.nodeType === 3) {
					var clean = node.nodeValue.replace(/[\u2642\u2640\u26b2]/g, '');
					if (clean !== node.nodeValue) node.nodeValue = clean;
				} else if (node.nodeType === 1 && node.nodeName !== 'SMALL' && !node.classList.contains('psn-sex')) {
					strong.removeChild(node);
				}
			}
			var small = strong.querySelector('small');
			if (small) {
				var lv = poke.level ? 'Lv.' + poke.level : '';
				if (lv && small.textContent !== lv) small.textContent = lv;
			}
			var sex = strong.querySelector('.psn-sex');
			var g = poke.gender === 'M' ? '\u2642' : poke.gender === 'F' ? '\u2640' : '';
			var wantCls = g ? 'psn-sex ' + (poke.gender === 'M' ? 'is-m' : 'is-f') : '';
			if (g) {
				if (!sex) {
					sex = document.createElement('i');
					if (small) strong.insertBefore(sex, small);
					else strong.appendChild(sex);
				}
				if (sex.textContent !== g) sex.textContent = g;
				if (sex.className !== wantCls) sex.className = wantCls;
			} else if (sex && sex.parentNode) {
				sex.parentNode.removeChild(sex);
			}
			var hptext = bar.querySelector('.hptext');
			if (hptext && typeof poke.hp === 'number' && poke.maxhp) {
				var txt = poke.hp + '/' + poke.maxhp;
				if (hptext.textContent !== txt) hptext.textContent = txt;
			}
			bar.classList.toggle('psn-bar-fainted', !!poke.fainted || poke.hp === 0);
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
		if (btn.classList.contains('disabled') || !btn.getClientRects().length) return;
		ro.__psnAutoReq = ro.request;
		try { btn.click(); } catch (e) {}
	}

	function syncRoom(room) {
		var inner = room.querySelector('.innerbattle');
		if (!inner) return;
		syncSprites(inner);
		syncTeamIcons(inner);
		var ro = window.PS && PS.rooms && PS.rooms[room.id.slice(5)];
		var battle = ro && ro.battle;
		if (battle) syncPlates(inner, battle);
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
			if (activeRoom) activeRoom.classList.remove('psn-battle-active');
			activeRoom = room;
			if (room) room.classList.add('psn-battle-active');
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
