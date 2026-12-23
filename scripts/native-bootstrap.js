// Pokémon Showdown! native bootstrap.
// Keeps the client's theme preference in step with the native setting that
// the app saved (installer choice, View menu, or the in-client Options dropdown).
(function () {
	var native = window.__PSNATIVE__ || {};
	var theme = native.theme === 'light' ? 'light' : 'dark';

	function invoke(cmd, args) {
		var internals = window.__TAURI_INTERNALS__;
		if (internals && internals.invoke) return internals.invoke(cmd, args);
		return Promise.resolve();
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
		} else if (++attempts > 600) {
			clearInterval(timer);
		}
	}, 100);
})();
