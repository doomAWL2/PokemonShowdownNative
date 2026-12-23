// Pokémon Showdown! Native extension - page bridge (isolated world).
// The native UI script runs in the page, where chrome.* is not available.
// This bridge passes Pokédex requests to the background service worker and
// returns the answer. Only requests to pokemondb.net are allowed.
(function () {
	'use strict';

	window.addEventListener('message', function (ev) {
		var d = ev.data;
		if (ev.source !== window || !d || d.source !== 'psn-page' || d.type !== 'pdb-fetch') return;
		var id = d.id;
		var reply = function (payload) {
			payload.source = 'psn-extension';
			payload.type = 'pdb-fetch-result';
			payload.id = id;
			try { window.postMessage(payload, window.location.origin); } catch (e) {}
		};
		if (typeof d.url !== 'string' || !/^https:\/\/pokemondb\.net\//.test(d.url)) {
			reply({ ok: false, error: 'Blocked URL.' });
			return;
		}
		try {
			chrome.runtime.sendMessage({ type: 'pdb-fetch', url: d.url }, function (res) {
				if (chrome.runtime.lastError) {
					reply({ ok: false, error: chrome.runtime.lastError.message || 'Request failed.' });
					return;
				}
				if (!res || !res.ok) {
					reply({ ok: false, error: (res && res.error) || 'Request failed.' });
					return;
				}
				reply({ ok: true, text: res.text });
			});
		} catch (e) {
			reply({ ok: false, error: String(e) });
		}
	});
})();
