// Pokémon Showdown! Native extension - background service worker.
// Fetches Pokédex pages from Pokémon Database for the page script. The site
// does not allow cross-origin requests, so the fetch runs here with the
// extension's host permission and the result is sent back to the tab.
'use strict';

var PDB_URL = /^https:\/\/pokemondb\.net\//;

function fetchPdbPage(url) {
	if (typeof url !== 'string' || !PDB_URL.test(url)) {
		return Promise.resolve({ ok: false, error: 'Blocked URL.' });
	}
	return fetch(url, {
		credentials: 'omit',
		headers: { Accept: 'text/html' },
	}).then(function (res) {
		if (!res.ok) throw new Error('HTTP ' + res.status);
		return res.text();
	}).then(function (text) {
		return { ok: true, text: text };
	}).catch(function (err) {
		return { ok: false, error: String((err && err.message) || err || 'Request failed.') };
	});
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
	if (!msg || msg.type !== 'pdb-fetch') return;
	var pageUrl = (sender && (sender.url || (sender.tab && sender.tab.url))) || '';
	if (pageUrl.indexOf('https://play.pokemonshowdown.com/') !== 0) {
		sendResponse({ ok: false, error: 'Not allowed.' });
		return true;
	}
	fetchPdbPage(msg.url).then(sendResponse);
	return true;
});

chrome.action.onClicked.addListener(function () {
	chrome.tabs.create({ url: 'https://play.pokemonshowdown.com/' });
});
