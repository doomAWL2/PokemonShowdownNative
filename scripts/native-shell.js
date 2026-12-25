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
	var SIDEBAR_TOGGLE_ID = 'psn-shell-sidebar-toggle';
	var SIDEBAR_KEY = 'psn_sidebar_collapsed';
	var CHAT_TOGGLE_CLASS = 'psn-battle-chat-toggle';
	var root = document.documentElement;
	var scheduled = false;
	var sidebarCollapsed = false;
	try { sidebarCollapsed = window.localStorage.getItem(SIDEBAR_KEY) === '1'; } catch (e) {}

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

	/* ---------------------------------------------------------------- */
	/* Sidebar collapse toggle                                          */
	/* ---------------------------------------------------------------- */

	function applySidebarState() {
		root.classList.toggle('psn-sidebar-collapsed', sidebarCollapsed);
		var btn = document.getElementById(SIDEBAR_TOGGLE_ID);
		if (btn) {
			btn.setAttribute('aria-expanded', sidebarCollapsed ? 'false' : 'true');
			btn.title = sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar';
			btn.setAttribute('aria-label', btn.title);
		}
	}

	function ensureSidebarToggle() {
		if (!document.body) return;
		var btn = document.getElementById(SIDEBAR_TOGGLE_ID);
		if (!btn) {
			btn = document.createElement('button');
			btn.id = SIDEBAR_TOGGLE_ID;
			btn.type = 'button';
			btn.className = 'psn-shell-sidebar-toggle';
			btn.innerHTML =
				'<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false">' +
					'<path d="M9.5 3 4.5 8l5 5M13.2 3 8.2 8l5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"/>' +
				'</svg>';
			btn.addEventListener('click', function () {
				sidebarCollapsed = !sidebarCollapsed;
				try { window.localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed ? '1' : '0'); } catch (e) {}
				applySidebarState();
				try { window.dispatchEvent(new Event('resize')); } catch (e) {}
				schedule();
			});
		}
		if (btn.parentNode !== document.body) document.body.appendChild(btn);
		applySidebarState();
	}

	/* ---------------------------------------------------------------- */
	/* Battle rooms                                                     */
	/* ---------------------------------------------------------------- */

	// Measure the battle chat input, so the battle log always ends exactly
	// above it and the newest chat line is never covered by the input box.
	function watchChatInput(room) {
		var add = room.querySelector('.chat-log-add');
		if (!add) return;
		var apply = function () {
			var h = Math.ceil(add.getBoundingClientRect().height);
			if (h < 20) return;
			if (room.style.getPropertyValue('--psn-chat-input-h') !== h + 'px') {
				room.style.setProperty('--psn-chat-input-h', h + 'px');
			}
		};
		apply();
		if (window.ResizeObserver && !add.__psnChatInputRO) {
			var ro = new ResizeObserver(apply);
			ro.observe(add);
			add.__psnChatInputRO = ro;
		}
	}

	function enhanceBattleRoom(room) {
		var wasBattle = room.classList.contains('psn-battle-room');
		room.classList.add('psn-battle-room');
		// The battle chat is the full-height right column again (v0.5.1).
		// Remove the old compact corner chat state and its toggle button.
		room.classList.remove('psn-battle-corner', 'psn-battle-chat-hidden');
		var oldToggle = room.querySelector('.' + CHAT_TOGGLE_CLASS);
		if (oldToggle && oldToggle.parentNode) oldToggle.parentNode.removeChild(oldToggle);
		watchChatInput(room);
		// The room was just marked: let the HUD code run again now that the
		// battle styles match this room.
		if (!wasBattle && window.PSNativeUI && typeof window.PSNativeUI.refreshBattleBars === 'function') {
			window.PSNativeUI.refreshBattleBars();
		}
	}

	function enhance() {
		ensureShellClass();
		ensureSidebarToggle();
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
			enhanceBattleRoom(rooms[i]);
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
		applySidebarState();

		var attempts = 0;
		var wait = setInterval(function () {
			if (document.getElementById('header')) {
				clearInterval(wait);
				enhance();
				schedule();
				// The shell class changes the battle layout scale, so ask the
				// client to lay its rooms out again once the class is in place.
				setTimeout(function () {
					try { window.dispatchEvent(new Event('resize')); } catch (e) {}
				}, 0);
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
