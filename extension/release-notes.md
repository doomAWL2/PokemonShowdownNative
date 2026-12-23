## Browser extension for Pokémon Showdown! Native

**Download:** `ShowdownBrowserExtentionUI.zip`

This is the Pokémon Showdown! Native look and tools as a browser extension. It runs on the real Pokémon Showdown! site (`play.pokemonshowdown.com`), so login, battles, chat and teams work as normal.

**Use the new Showdown client:** open https://play.pokemonshowdown.com/beta once. It switches your browser to the new Showdown design, and the full Native layout appears. On the old Showdown design you still get the Tools dock (Pokédex, Type chart, Settings), but not the sidebar and Home dashboard.

It works in Chromium browsers: **Google Chrome, Microsoft Edge, Vivaldi, Opera GX, Brave and other Chromium browsers** (browser version 111 or newer).

### Install (Load unpacked)
1. Download `ShowdownBrowserExtentionUI.zip` and unzip it to a folder you keep.
2. Open the extensions page in your browser:
   - Chrome / Brave: `chrome://extensions`
   - Vivaldi: `vivaldi://extensions`
   - Opera GX: `opera://extensions`
   - Edge: `edge://extensions`
3. Turn on **Developer mode**.
4. Click **Load unpacked** and pick the unzipped folder (the one that contains `manifest.json`).
5. Open https://play.pokemonshowdown.com/beta if you have not tried the new Showdown client yet, then reload the page. The new sidebar, Home dashboard and Tools dock (Pokédex, Type chart, Settings) appear automatically.

The folder must stay where it is. To update, download the new zip, replace the files in the folder, then click **Reload** on the extensions page and reload Showdown.

### What it includes
- Left sidebar with the Hide/Show button, brand block and Home dashboard (new Showdown client).
- Pokédex, type chart, hover stats, settings, fullscreen button and zoom shortcuts.
- Battle room styling: full-height right chat column, compact move and switch deck that fits, battle tab badges, full green HP bars.
- Settings and Pokédex cache are saved in the browser.

### Differences from the Windows app
- No installer, auto-updater or version switcher; update by loading the new zip.
- The battle stage stays at the site's standard size, because the extension cannot change the live site's own layout code.
- Theme follows the site's own dark/light setting.
- The old Showdown client only gets the Tools dock and overlays; the sidebar layout needs the new client.

Licence: AGPL-3.0. Source: https://github.com/doomAWL2/PokemonShowdownNative
