// Battle arena backgrounds.
//
// Replaces the flat 2D battle backdrop with a stadium picture from Pokémon
// Sword and Shield (/native/arenas, copied by scripts/prepare-dist.mjs). The
// battle's own backdrop picks the stadium: snow, water, forest, cave, dark,
// city or meadow. Sprites, HP bars, weather banner and the message bar stay
// where they are; only the picture behind them changes.
//
// If the pictures are not there (for example in the browser extension), the
// normal Showdown backdrop stays on screen.
//
// See vendor/arenas/README.md for the picture source.

(function () {
	'use strict';

	var ARENA_BASE = '/native/arenas/';
	// Floor lines in the arena picture (fraction of the picture height).
	var ARENA_NEAR_SRC = 0.86;
	var ARENA_FAR_SRC = 0.70;
	// Floor lines on the battle stage (fraction of the stage height): the
	// bottom of the player's sprite box (near) and of the opponent's (far).
	var ARENA_NEAR_Y = 0.77;
	var ARENA_FAR_Y = 0.54;
	// Horizontal centre of the visible part of the picture.
	var ARENA_FOCUS_X = 0.5;
	var BG_ASPECT = 16 / 9;
	var BG_MIN_W = 1280;
	var BG_MAX_W = 1920;
	var TICK_MS = 120;

	// Which stadiums fit each kind of Showdown backdrop.
	var ARENA_SETS = {
		snow: ['circhester'],
		desert: ['motostoke'],
		water: ['hulbury'],
		forest: ['turffield'],
		cave: ['hammerlocke'],
		dark: ['ballonlea'],
		city: ['wyndon', 'standard'],
		meadow: ['wyndon', 'turffield', 'motostoke', 'standard'],
	};

	function arenaCandidates(backdrop) {
		var s = String(backdrop || '').toLowerCase();
		if (/dark/.test(s)) return ARENA_SETS.dark;
		if (/snow|ice|hail|winter/.test(s)) return ARENA_SETS.snow;
		if (/desert|sand|canyon|earth/.test(s)) return ARENA_SETS.desert;
		if (/forest|wood|grove/.test(s)) return ARENA_SETS.forest;
		if (/cave|mine|thunder|power/.test(s)) return ARENA_SETS.cave;
		if (/beach|shore|sea|ocean|water|river|rain|harbor|lake|aqua|wallace/.test(s)) return ARENA_SETS.water;
		if (/city|library|arena|sky|pillar|indoors|stadium|league|drake/.test(s)) return ARENA_SETS.city;
		return ARENA_SETS.meadow;
	}

	function hashStr(s) {
		var h = 2166136261;
		s = String(s || '');
		for (var i = 0; i < s.length; i++) {
			h ^= s.charCodeAt(i);
			h = Math.imul(h, 16777619);
		}
		return h >>> 0;
	}

	// The same backdrop always gets the same stadium.
	function arenaPick(key) {
		var list = arenaCandidates(key);
		return list[hashStr(key) % list.length];
	}

	var images = {}; // name -> { img, ok, failed }
	function arenaImage(name) {
		var rec = images[name];
		if (rec) return rec;
		rec = { img: new Image(), ok: false, failed: false };
		rec.img.onload = function () { rec.ok = true; };
		rec.img.onerror = function () { rec.failed = true; };
		rec.img.src = ARENA_BASE + name + '.jpg';
		images[name] = rec;
		return rec;
	}

	var stages = new Map(); // .innerbattle element -> { canvas, ctx, ... }

	function backdropEl(stage) {
		for (var i = 0; i < stage.children.length; i++) {
			var el = stage.children[i];
			if (el.classList && el.classList.contains('backdrop')) return el;
		}
		return null;
	}

	function remove(stage, rec) {
		if (rec && rec.canvas && rec.canvas.parentNode) rec.canvas.parentNode.removeChild(rec.canvas);
		if (rec) { rec.canvas = null; rec.ctx = null; }
		if (stage) stage.classList.remove('psn-arena-on');
	}

	function attach(stage) {
		if (stages.has(stage) || stage.__psnArenaOff) return;
		if (stage.querySelector(':scope > canvas.psn-arena-bg')) return;
		var bd = backdropEl(stage);
		if (!bd) return; // wait until the battle has its backdrop
		var c = document.createElement('canvas');
		c.className = 'psn-arena-bg';
		c.setAttribute('aria-hidden', 'true');
		c.width = BG_MIN_W;
		c.height = Math.round(BG_MIN_W / BG_ASPECT);
		bd.parentNode.insertBefore(c, bd.nextSibling);
		stages.set(stage, {
			canvas: c,
			ctx: c.getContext('2d'),
			key: null,
			name: '',
			w: 0,
			h: 0,
			ok: false,
			drawn: false,
		});
	}

	// Draw the picture so that its near and far floor lines land on the near
	// and far sprite lines of the stage.
	function draw(rec, entry) {
		var c = rec.canvas, x = rec.ctx;
		var w = c.width, h = c.height;
		x.clearRect(0, 0, w, h);
		if (!entry || !entry.ok) {
			x.fillStyle = '#0c131c';
			x.fillRect(0, 0, w, h);
			return;
		}
		var img = entry.img;
		var zoom = (ARENA_NEAR_Y - ARENA_FAR_Y) / (ARENA_NEAR_SRC - ARENA_FAR_SRC);
		var top = ARENA_NEAR_Y - zoom * ARENA_NEAR_SRC;
		var drawH = h * zoom;
		var drawW = drawH * (img.naturalWidth / img.naturalHeight);
		if (drawW < w) {
			var k = w / drawW;
			drawW = w;
			drawH *= k;
		}
		x.imageSmoothingEnabled = true;
		try { x.imageSmoothingQuality = 'high'; } catch (e) {}
		x.fillStyle = '#000000';
		x.fillRect(0, 0, w, h);
		x.drawImage(img, w * ARENA_FOCUS_X - drawW / 2, h * top, drawW, drawH);
	}

	function tick() {
		try {
			var all = document.querySelectorAll('.innerbattle');
			for (var i = 0; i < all.length; i++) attach(all[i]);
			stages.forEach(function (rec, stage) {
				if (!stage.isConnected || !rec.canvas) {
					remove(stage, rec);
					stages.delete(stage);
					return;
				}
				var bd = backdropEl(stage);
				var key = bd ? ((bd.style.backgroundImage || '') + ' ' + (bd.className || '')) : 'plain';
				if (rec.key !== key) {
					rec.key = key;
					rec.name = arenaPick(key);
					rec.w = 0;
				}
				var entry = arenaImage(rec.name);
				if (entry.failed) {
					// No arena pictures: keep the normal Showdown backdrop.
					stage.__psnArenaOff = true;
					remove(stage, rec);
					stages.delete(stage);
					return;
				}
				stage.classList.toggle('psn-arena-on', !!entry.ok);
				var dpr = Math.min(window.devicePixelRatio || 1, 2);
				var rect = stage.getBoundingClientRect();
				var w = Math.round((rect.width || 640) * dpr);
				w = Math.max(BG_MIN_W, Math.min(BG_MAX_W, w));
				var h = Math.round(w / BG_ASPECT);
				if (rec.w === w && rec.h === h && rec.drawn === entry.ok) return;
				if (rec.canvas.width !== w || rec.canvas.height !== h) {
					rec.canvas.width = w;
					rec.canvas.height = h;
				}
				rec.w = w;
				rec.h = h;
				rec.ok = entry.ok;
				draw(rec, entry);
				rec.drawn = entry.ok;
			});
		} catch (err) {
			// Never break the battle page.
		}
	}

	window.setInterval(tick, TICK_MS);
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tick);
	else tick();
})();
