# Pokémon Showdown! Native

A native Windows desktop app for Pokémon Showdown!, built with [Tauri](https://tauri.app) (Rust) around the official open-source Showdown client.

The app is a Rust shell (small, fast, no bundled browser) around the Showdown web client, which is licensed **AGPL-3.0**. This project is therefore also AGPL-3.0. Any modified version you distribute must be published under the same license.

![Battle on a Pokémon Sword/Shield stadium behind the Pokémon, reworked Your team and Opponent cards at the sides, and the move deck below](docs/v1.5-battle.webp)

## New in v1.5.0: stadium arenas and reworked battle cards

This release replaces the 1.5.0–2.0.0 line. Those releases added 3D battle models and a fullscreen battle screen; both are removed. The app is back on the classic battle layout with 2D animated sprites and the chat column, and keeps two things from that work:

- **Game arenas.** Every battle now takes place in a stadium from *Pokémon Sword and Shield* instead of the flat 2D backdrop: Wyndon, Turffield, Hulbury, Motostoke, Ballonlea, Circhester, Hammerlocke or the standard stadium. The battle's own backdrop picks the arena: snow backdrops fight in Circhester, water backdrops in Hulbury, forest in Turffield, cave in Hammerlocke, dark in Ballonlea, desert in Motostoke, city in Wyndon or the standard stadium. The picture fills the battle stage behind your Pokémon and the opponent. If the pictures are not there (browser extension), the normal Showdown backdrop stays.
- **Reworked battle side cards.** The player and opponent cards are now dark glass panels with a **Your team** / **Opponent** label, the trainer name, a framed trainer portrait with a team colour strip and the six team slots in a 2 × 3 grid. Doubles and FFA cards use a compact layout.
- **Hover cards and Pokédex sprites for new forms.** Hover cards and the Pokédex find the right sprite for hyphenated forms (Rapidash-Galar, Charizard-Mega-X, Charizard-Gmax, ...), and a form without its own sprite falls back to its base species sprite instead of a blank box.

**Coming from 2.0.0?** Open **Settings → Updates**, find **v1.5.0** in the list and click **Install this version**. The app downloads the setup, restarts itself and shows the change log.

## Download

Each release has two files:

- **PokemonShowdown-Setup-x64.exe**: the installer. It lets you choose the install folder, has a Start Menu shortcut (on by default), an optional desktop shortcut, and a choice of dark or light theme (dark by default).
- **PokemonShowdown-Portable-x64.zip**: no installer. Unzip anywhere and run `Pokemon Showdown.exe`. Settings are saved in that folder.

Requires Microsoft Edge WebView2, which is included in Windows 10 and 11. The installer downloads it if it's missing.

See [CHANGELOG.md](CHANGELOG.md) for every change, and the release notes for a short summary of each release.

## Browser extension (free download)

The same look and tools are also available as a Chromium browser extension for **Chrome, Edge, Vivaldi, Opera GX and Brave** (no store account needed). Download `ShowdownBrowserExtentionUI.zip` from the public release [extension-latest](https://github.com/doomAWL2/PokemonShowdownNative/releases/tag/extension-latest) or from the Actions artifact, unzip it, turn on Developer mode on your browser's extensions page and click **Load unpacked**. Then open https://play.pokemonshowdown.com/beta once to use the new Showdown client with the full sidebar layout. See [extension/README.md](extension/README.md) for details and limits.

## Features (v1.5.0)

- **Stadium arenas and reworked battle cards (v1.5.0).** Battles show a Pokémon Sword/Shield stadium behind the Pokémon (picked by the battle's backdrop) instead of the flat 2D backdrop, and the player and opponent cards are dark glass panels with a Your team / Opponent label, a trainer name, a framed trainer portrait with a team colour strip and the six team slots in a 2 × 3 grid. Battles use the classic side-by-side layout with the chat column and Showdown's 2D animated sprites; hover cards and the Pokédex find sprites for hyphenated forms.
- **Sidebar and battle layout (v0.5.0–v0.5.1).** Hide and show the sidebar with the button in the sidebar header (the choice is remembered). In battles, the stage can grow up to 1.55× its base size, the move and switch deck is a little more compact so it fits without a scrollbar, and the battle chat fills the full-height right column. Battle rooms in the sidebar show the format badge above the player names.
- **Update popup and version switcher.** The app checks GitHub for a newer release at start and offers **Update now** or **Not now**. Settings → Updates keeps the available update and lists every release, so you can install an older or newer version. Since v0.5.3, **Update now** downloads the update in the background with a download bar, runs the setup silently, restarts the app, and shows the change log with a **Close** button. If Windows asks for admin rights (UAC), choose **Yes**.
- **Online and login.** Connects directly to the Showdown game server and sends login server queries through a Rust proxy with saved cookies, so login works from the app.
- **New layout.** Left app sidebar, Home dashboard with Quick Battle hero and action tiles, battle command deck, modern chat feed and composer, and a clean geometric background. Sharp dark and light themes. Switch theme from Settings or the client's Options. The choice is saved.
- **Showdex built in (v1.0.0).** Showdex v1.4.2 (damage calculator, Honkdex, Notedex, Teamdex) loads inside the desktop app. Open it from the floating **Showdex** tab on the right edge of the window or with **Alt+S**; it opens on start only when you turn that on. Showdex's telemetry is off. Source and changes: `vendor/showdex/`.
- **Settings with categories.** Appearance (theme, UI zoom, reduce motion, compact chat, start in fullscreen), Audio (mute, music, effects, notifications), Battle (hover stats), Chat (compact chat, hide user list), Showdex (Showdex on/off, Showdex tab, open at start, calculator in battles), Updates and About (reset all settings).
- **Pokédex popup (v0.4.0).** Pokémon Database general info (species category, Pokédex entries, training and breeding data) and moves learned per generation (Level up, TM/HM, Egg, Tutor, Other), Showdown ability descriptions and move descriptions, gen-aware type matchups, format/tier info that follows the battle format selected on Home (including Ubers), Pokémon Database sprites and animated sprites for every species and form, and a Generation selector (Gen 1–9 or battle select).
- **Type chart.** Built-in 18×18 attacking/defending type chart with a Generation selector (Gen 1–9) so older-generation rules apply.
- **Fullscreen and shortcuts.** In-app **Fullscreen** button in the Tools dock, F11 to toggle fullscreen, Ctrl + / Ctrl − / Ctrl 0 to zoom and F5 / Ctrl R to reload. The native menu bar was removed in v0.4.0.
- **Hover stats.** Hover a Pokémon in a battle to see types, abilities and base stats.
- **Everything the official client does:** chat rooms, battles, teambuilder, ladder, tournaments, replays, and the client's own sound panel and type chart.
- **Tools dock:** Pokédex, Type chart, Settings and Fullscreen in the sidebar; teambuilder, ladder, music and sound stay reachable from the client's own navigation.

### Known limits

- The Windows build is compiled in GitHub Actions; this release was built and checked on Linux only. Live login and battles were checked against the live server in a browser with the native flag, but not inside the packaged Windows app.
- The icon is based on a 32×32 source, so it looks soft at large sizes.
- Sprites and animated sprite data load from Pokémon Database and the live Showdown servers at runtime, so the app needs internet access. Pokédex data is cached locally after the first view; if Pokémon Database cannot be reached, moves fall back to the bundled Showdown learnsets.
- Showdex downloads its Smogon/pkmn sets and fonts from the internet. Without internet it runs on the data bundled in `vendor/showdex/` and system fonts.

## Building

Requirements: Node.js 24.12 or newer, Rust (stable), and on Windows the WebView2 runtime.

```sh
npm ci --ignore-scripts

# Game data (needs the Showdown server checkout, see .github/workflows/release.yml)
git clone --depth 1 https://github.com/smogon/pokemon-showdown.git caches/pokemon-showdown
(cd caches/pokemon-showdown && npm install --ignore-scripts && node build)
node build full

# Desktop app
npm run native:dev      # run in development
npm run native:build    # build the installer (Windows) or the bare app elsewhere
```

`native:build` runs `scripts/prepare-dist.mjs` first, which checks that the client is built and writes the app's entry page.

### Releases

Pushing a tag such as `v0.2.0` runs `.github/workflows/release.yml` on Windows. It builds the installer and the portable zip, then publishes a GitHub Release with the notes from `.github/release-notes/<tag>.md` and attaches `CHANGELOG.md`.

## Layout

| Path | What it is |
| --- | --- |
| `play.pokemonshowdown.com/` | The Showdown client (upstream source, plus `style/native-theme.css`) |
| `src-tauri/` | The Rust shell: window, fullscreen, saved settings, login proxy, update helper, Pokédex fetch, installer config |
| `src-tauri/nsis/hooks.nsh` | Installer page with the desktop-shortcut and theme choices |
| `scripts/` | `prepare-dist.mjs` (writes the entry page), `native-shell.js`/`native-shell.css` (layout shell and Home dashboard), `native-ui.js`/`native-ui.css` (Pokédex, type chart, settings, updates, hover stats, fullscreen toggle), and `native-bootstrap.js` (theme sync) |
| `vendor/showdex/` | Showdex v1.4.2 standalone build (AGPL-3.0) copied to `/showdex` by `scripts/prepare-dist.mjs`; see `README-native.md` there |
| `CHANGELOG.md` | Full change log for every release |
| `.github/workflows/release.yml` | Windows build and release |

## Credits and licence

The Pokémon Showdown client is by Guangcong Luo (Zarel) and contributors, AGPL-3.0. See `UPSTREAM-README.md`. Showdex is by doshidak and contributors, AGPL-3.0 (https://github.com/doshidak/showdex). Pokémon is a trademark of Nintendo, Game Freak, and Creatures Inc.
