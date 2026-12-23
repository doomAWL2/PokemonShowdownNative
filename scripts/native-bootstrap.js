// Pokémon Showdown! native bootstrap.
// Keeps the client's theme preference in step with the native setting that
// the app saved (installer choice, View menu, or the in-client Options dropdown).
// Also asks the native UI script to refresh its battle bar and dock once the
// client is up. Everything here is optional: a missing bridge or a missing
// PSNativeUI does nothing.
(function () {
	var native = window.__PSNATIVE__ || {};
	var theme = native.theme === 'light' ? 'light' : 'dark';

	function invoke(cmd, args) {
		var internals = window.__TAURI_INTERNALS__;
		if (internals && internals.invoke) return internals.invoke(cmd, args);
		return Promise.resolve();
	}

	function nativeUI() {
		return window.PSNativeUI || null;
	}

	var attempts = 0;
	var timer = setInterval(function () {
		if (window.PS && PS.prefs && PS.prefs.subscribeAndRun) {
			clearInterval(timer);
			if (PS.prefs.theme !== theme) PS.prefs.set('theme', theme);
			PS.prefs.subscribeAndRun(function (key) {
				if (key && key !== 'theme') return;
				var chosen = PS.prefs.theme;
				if ((chosen === 'dark' || chosen === 'light') && chosen !== theme) {
					theme = chosen;
					invoke('set_theme', { theme: chosen }).catch(function () {});
				}
			});
			var ui = nativeUI();
			if (ui && typeof ui.refreshBattleBars === 'function') {
				try { ui.refreshBattleBars(); } catch (e) {}
			}
			// Keep the dock and splitter in step when the client re-renders.
			window.addEventListener('resize', function () {
				var current = nativeUI();
				if (current && typeof current.refreshBattleBars === 'function') {
					try { current.refreshBattleBars(); } catch (e) {}
				}
			});
		} else if (++attempts > 600) {
			clearInterval(timer);
		}
	}, 100);
})();
