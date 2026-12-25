# Pokémon Showdown! Native

A native Windows desktop app for Pokémon Showdown!, built with [Tauri](https://tauri.app) (Rust) around the official open-source Showdown client.

The app is a Rust shell (small, fast, no bundled browser) around the Showdown web client, which is licensed **AGPL-3.0**. This project is therefore also AGPL-3.0. Any modified version you distribute must be published under the same license.

![Classic Showdown battle screen with the native HP bar panels, the small Poké Ball team rows inside the battle corners, a larger battle stage and the move deck below](docs/v1.5-battle.webp)

![Doubles battle with the compact one-row HP bars, status and stat-change chips, and the grey, yellow and red team balls](docs/v1.5-battle-doubles.webp)

## New in v1.5.0: native battle look on the normal Showdown battlefield

This release replaces the 1.5.0–2.0.0 line. Those releases added 3D battle models, a fullscreen battle screen and custom arena pictures; all of them are removed. The app is back on the classic battle layout with 2D animated sprites and the chat column. Battles use the normal Pokémon Showdown battlefield again: the original Showdown backdrops, camera and Pokémon positions are unchanged.

- **Reworked battle HP bars.** Showdown's own HP bars now use the app's style: a dark glass panel with the side colour strip, the name and level, a flat HP bar (green, yellow or red), the HP percentage in a badge, and small flat labels for status and stat changes. The bars stay in Showdown's own place and keep Showdown's own size; nothing on the battle field moves.
- **Status effects on their own line.** In singles, doubles and FFA the status chips sit on a new line under the name and wrap inside the panel: the status condition (BRN, PAR, ...), every stat change (2× Atk, 0.67× Spe) and every other condition, such as Charged (Bellibolt), Confused, Leech Seed or Taunt. Pokemon names stay whole. In doubles and FFA the lower bar of each side moves down when the upper bar grows, so stacked bars never cover each other.
- **Team ball HUD inside the battle.** The big side cards are gone. A small row of Poké Balls sits on the battle field: your team at the bottom-left, the opponent's at the top-right, with a bigger gap between ball 3 and ball 4. A red/white ball is healthy, a yellow ball has a status condition (also after it switches out) and a grey ball has fainted. The trainer name is its own small pill under the balls, as wide as the name needs (never cut off); hover the name for the trainer avatar.
- **Ball hover card.** Hover a ball to check the Pokémon inside: current HP, status, every stat change and condition, Ability, Item, Tera type, known moves and stats (your own team shows its full set and current stats; opponents show what has been revealed). The card is solid, so UI under it does not show through. Your own balls never say "Not revealed".
- **Bigger battle stage, smaller chat.** The stage grows up to 1.75× its base size, so the field is wider to the right and the chat column is narrower. The move deck is a little tighter so the moves and switches still fit under the larger stage.
- **No clipped last chat line.** The battle chat log ends at the top of the chat input with a small gap under the last line, so the newest message is fully visible when you send it.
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

- **Native battle look (v1.5.0).** Battles use the normal Pokémon Showdown battlefield: original backdrops, camera and Pokémon positions. The Pokémon HP bars are dark glass panels in the app's style (side colour strip, flat HP bar with the percentage in a badge, flat status and stat-change labels); doubles and FFA use a compact one-row panel. The big side cards are replaced by a row of Poké Ball team icons inside the battle corners (red = healthy, yellow = status condition, grey = fainted; the trainer name sits in a pill under the balls, hover it for the avatar). Hover a ball for a solid card with the current HP, status, conditions, known moves/ability/item and stats of the Pokémon inside. In doubles and FFA the status chips get their own wrapped line and the lower bar moves down when the upper bar grows. The stage is larger, the chat column is narrower, and the last chat line stays above the input. Battles use the classic side-by-side layout with the chat column and Showdown's 2D animated sprites; hover cards and the Pokédex find sprites for hyphenated forms.
- **Sidebar and battle layout (v0.5.0–v1.5.0).** Hide and show the sidebar with the button in the sidebar header (the choice is remembered). In battles, the stage can grow up to 1.75× its base size, the move and switch deck is a little more compact so it fits under the stage, and the battle chat fills the full-height right column. Battle rooms in the sidebar show the format badge above the player names.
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

- The Windows build is compiled in GitHub Actions; this release was built and checked on Linux only. The battle layout was checked in a browser with the native flag and test battle data (single and double battles), but not in a live ladder battle or inside the packaged Windows app.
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
