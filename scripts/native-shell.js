// Pokémon Showdown! native app shell.
// ----------------------------------------------------------------
// Moves the client into its vertical-tab layout and upgrades it:
//   - a branded left application sidebar (navigation rail)
//   - a bento-style Home dashboard
//   - battle command deck / chat chrome styling (native-shell.css)
//
// Everything here is progressive: the base client keeps working if an
// element is missing. Only ids starting with "psn-shell-" are used so we
// never clash with the native UI overlay (PSNativeUI).
(function () {
	'use strict';

	var BRAND_ID = 'psn-shell-brand';
	var root = document.documentElement;
	var scheduled = false;

	// The client rewrites <body class="dark"> when the theme changes, which
	// drops our class. Keep it applied from a dedicated observer.
	function ensureShellClass() {
		if (document.body && !document.body.classList.contains('psn-shell')) {
			document.body.classList.add('psn-shell');
		}
		if (!root.classList.contains('psn-shell-root')) {
			root.classList.add('psn-shell-root');
		}
	}

	/* ---------------------------------------------------------------- */
	/* Sidebar brand block                                              */
	/* ---------------------------------------------------------------- */

	var BRAND_MARK =
		'<span class="psn-shell-mark" aria-hidden="true">' +
			'<svg viewBox="0 0 40 40" width="36" height="36" focusable="false">' +
				'<defs><linearGradient id="psn-shell-grad" x1="0" y1="0" x2="1" y2="1">' +
					'<stop offset="0" stop-color="#ff5a5f"/><stop offset="1" stop-color="#c9232c"/>' +
				'</linearGradient></defs>' +
				'<path d="M20 1.5 38.5 20 20 38.5 1.5 20Z" fill="url(#psn-shell-grad)"/>' +
				'<path d="M20 8.5 31.5 20 20 31.5 8.5 20Z" fill="rgba(8,11,15,.58)"/>' +
				'<circle cx="20" cy="20" r="7.2" fill="none" stroke="#fff" stroke-width="2.2"/>' +
				'<path d="M12.8 20h5.2M22 20h5.2" stroke="#fff" stroke-width="2.2"/>' +
				'<circle cx="20" cy="20" r="2.4" fill="#fff"/>' +
			'</svg>' +
		'</span>' +
		'<span class="psn-shell-word">' +
			'<span class="psn-shell-word-top">Pok&eacute;mon</span>' +
			'<span class="psn-shell-word-main">Showdown</span>' +
			'<span class="psn-shell-word-tag">Native</span>' +
		'</span>';

	function ensureBrand(header) {
		var brand = document.getElementById(BRAND_ID);
		if (!brand) {
			brand = document.createElement('div');
			brand.id = BRAND_ID;
			brand.className = 'psn-shell-brand';
			brand.innerHTML = BRAND_MARK;
		}
		if (brand.parentNode !== header || header.firstChild !== brand) {
			header.insertBefore(brand, header.firstChild);
		}
	}

	/* ---------------------------------------------------------------- */
	/* Layout helpers                                                   */
	/* ---------------------------------------------------------------- */

	function forceVerticalLayout() {
		try {
			if (window.PS && PS.prefs && PS.prefs.onepanel !== 'vertical') {
				PS.prefs.set('onepanel', 'vertical');
			}
		} catch (e) {}
	}

	function enhance() {
		ensureShellClass();
		var header = document.getElementById('header');
		if (header && header.classList.contains('header-vertical')) {
			ensureBrand(header);
		}

		// Mark the Home room so its dashboard layout is scoped.
		var home = document.getElementById('room-');
		if (home) {
			home.classList.add('psn-home');
		} else {
			var oldHome = document.querySelector('.psn-home');
			if (oldHome) oldHome.classList.remove('psn-home');
		}

		// Mark battle rooms (used for the stage/command-deck styling).
		var rooms = document.querySelectorAll('.ps-room[id^="room-battle-"]');
		for (var i = 0; i < rooms.length; i++) {
			rooms[i].classList.add('psn-battle-room');
		}
	}

	function schedule() {
		if (scheduled) return;
		scheduled = true;
		var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
		raf(function () {
			scheduled = false;
			enhance();
		});
	}

	/* ---------------------------------------------------------------- */
	/* Keyboard shortcuts (the native menu bar is gone)                 */
	/* ---------------------------------------------------------------- */

	function setZoom(step) {
		var current = parseFloat(document.body.style.zoom || '1');
		if (!isFinite(current)) current = 1;
		var next = step === 0 ? 1 : Math.max(0.5, Math.min(2, current + step));
		document.body.style.zoom = next === 1 ? '' : String(Math.round(next * 100) / 100);
	}

	function onKeyDown(ev) {
		if (!ev || ev.isComposing) return;
		var key = ev.key;
		if (key === 'F11') {
			ev.preventDefault();
			if (window.PSNativeUI && typeof window.PSNativeUI.toggleFullscreen === 'function') {
				window.PSNativeUI.toggleFullscreen();
			} else if (window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke) {
				window.__TAURI_INTERNALS__.invoke('toggle_fullscreen').catch(function () {});
			}
			return;
		}
		if (key === 'F5' || ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && (key === 'r' || key === 'R'))) {
			ev.preventDefault();
			window.location.reload();
			return;
		}
		if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
		if (key === '=' || key === '+' || key === 'NumpadAdd') {
			ev.preventDefault();
			setZoom(0.1);
		} else if (key === '-' || key === '_' || key === 'NumpadSubtract') {
			ev.preventDefault();
			setZoom(-0.1);
		} else if (key === '0' || key === 'Numpad0') {
			ev.preventDefault();
			setZoom(0);
		}
	}

	/* ---------------------------------------------------------------- */
	/* Boot                                                             */
	/* ---------------------------------------------------------------- */

	function start() {
		forceVerticalLayout();
		document.addEventListener('keydown', onKeyDown, true);

		var attempts = 0;
		var wait = setInterval(function () {
			if (document.getElementById('header')) {
				clearInterval(wait);
				enhance();
				schedule();
			} else if (++attempts > 200) {
				clearInterval(wait);
			}
		}, 50);

		try {
			var observer = new MutationObserver(schedule);
			observer.observe(document.body, { childList: true, subtree: true });
			var classObserver = new MutationObserver(function () {
				enhance();
			});
			classObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
		} catch (e) {}

		window.addEventListener('resize', schedule);

		// Keep the shell's vertical layout even if a client preference or a
		// reload resets the layout to horizontal.
		setInterval(forceVerticalLayout, 2500);
	}

	function whenClientReady(cb) {
		var tries = 0;
		var timer = setInterval(function () {
			if (window.PS && PS.prefs) {
				clearInterval(timer);
				cb();
			} else if (++tries > 600) {
				clearInterval(timer);
			}
		}, 50);
	}

	if (document.body) {
		whenClientReady(start);
	} else {
		document.addEventListener('DOMContentLoaded', function () {
			whenClientReady(start);
		});
	}

	window.PSNativeShell = {
		refresh: enhance,
	};
})();
