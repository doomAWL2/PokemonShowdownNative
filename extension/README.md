# Pokémon Showdown! Native - browser extension

The native look and tools as a Chromium extension for the live site
`https://play.pokemonshowdown.com/`. It works in Chrome, Edge, Vivaldi,
Opera GX, Brave and other Chromium browsers (version 111 or newer).

## Download

- Public release: https://github.com/doomAWL2/PokemonShowdownNative/releases/tag/extension-latest
  (file `ShowdownBrowserExtentionUI.zip`, always the latest build from `main`).
- Or from GitHub Actions: the latest run of **Extension (Chrome / Vivaldi / Opera GX)**
  has the artifact `ShowdownBrowserExtentionUI`.

Unzip it, open your browser's extensions page (`chrome://extensions`,
`vivaldi://extensions`, `opera://extensions` or `edge://extensions`), turn on
**Developer mode**, click **Load unpacked** and choose the unzipped folder
(the one with `manifest.json`). Then open https://play.pokemonshowdown.com/beta
once (this turns on the new Showdown client in that browser), and reload.

The sidebar, Home dashboard and battle layout need the new Showdown client.
The old client at the plain root URL only gets the Tools dock (Pokédex, Type
chart, Settings) and its overlays.

## How it is built

`node extension/build.mjs` writes `dist/extension/` and
`dist/ShowdownBrowserExtentionUI.zip`. The version comes from
`src-tauri/tauri.conf.json`.

The extension reuses the native scripts and styles, so there is one copy of
the code to edit:

- `scripts/native-shell.js`, `scripts/native-shell.css`
- `scripts/native-ui.js`, `scripts/native-ui.css`
- `play.pokemonshowdown.com/style/native-theme.css`

Extension-only parts:

- `manifest.json`: content scripts for `https://play.pokemonshowdown.com/*` (both the old and the new client pages).
  The page scripts run in the page's main world, and `bridge.js` runs in the
  isolated extension world.
- `bridge.js` + `background.js`: the Pokédex detail pages come from
  `pokemondb.net`, which does not allow cross-origin reads. The bridge sends
  those requests to the background worker, which fetches them with the
  extension's host permission.
- `config.js` (written by the build): sets `window.__PSNATIVE__` with the
  version and `extension: true`, so the shared scripts save settings in the
  browser and skip the desktop updater.
- `extension.css`: hides the desktop-only Updates settings tab.
- `data/`: ability and move text generated from Pokémon Showdown server data
  (same files the Windows app writes in `scripts/prepare-dist.mjs`).
- `icons/`: app icon in 16, 32, 48 and 128 px.

## Limits

- The battle stage stays at the live site's standard size: the larger stage
  from the Windows app lives in the client source (`client-main.ts`), which
  an extension cannot change.
- Updates are manual (download the new zip and reload it).
- The full layout needs the new Showdown client; see above.

## Licence

AGPL-3.0, the same as the project and the Showdown client.
