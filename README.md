# Pokémon Showdown! Native

A native Windows desktop app for Pokémon Showdown!, built with [Tauri](https://tauri.app) (Rust) around the official open-source Showdown client.

The app is a Rust shell (small, fast, no bundled browser) around the Showdown web client, which is licensed **AGPL-3.0**. This project is therefore also AGPL-3.0. Any modified version you distribute must be published under the same license.

![Gyarados and Charizard on a canyon arena, both fully visible with 3D battle sprites](docs/v1.9-battle.webp)

## New in v1.9.0: 3D Pokémon are never cut off

- **Bigger view, every Pokémon.** Every 3D sprite now draws on a canvas with extra room on all sides (kept inside the battle stage), so moving poses stay inside the view: the idle sway, a mane, a tail, wings, attacks and hit reactions. Before, the canvas was only the 2D sprite box, so anything that moved past its edge was cut off (for example Tauros's mane and tail).
- **Camera fitted to the real model.** The viewer projects points across each model's idle poses and solves the camera distance, angle and sideways offset, so the outline sits centred and its lowest point rests on the arena floor line. Deep models (quadrupeds, or a model seen at an angle) no longer sit off-centre or lose their near side.
- **Shadow under the feet.** The soft contact shadow now sits under the points that touch the ground (paws, feet, tail tip).
- **From v1.8.0:** 3D models stand upright on the ground line of the arena, seen from a camera above them, with a soft shadow under them.
- **Still 3D by default.** 992 normal and 984 shiny models with idle, attack, special and hit animations. Turn it off in **Settings → Battle → 3D battle sprites**.

Arena pictures: [vendor/arenas/README.md](vendor/arenas/README.md). Models: [vendor/pokemon3d/README.md](vendor/pokemon3d/README.md).

## Download

Each release has two files:

- **PokemonShowdown-Setup-x64.exe**: the installer. It lets you choose the install folder, has a Start Menu shortcut (on by default), an optional desktop shortcut, and a choice of dark or light theme (dark by default).
- **PokemonShowdown-Portable-x64.zip**: no installer. Unzip anywhere and run `Pokemon Showdown.exe`. Settings are saved in that folder.

Requires Microsoft Edge WebView2, which is included in Windows 10 and 11. The installer downloads it if it's missing.

See [CHANGELOG.md](CHANGELOG.md) for every change, and the release notes for a short summary of each release.

## Browser extension (free download)

The same look and tools are also available as a Chromium browser extension for **Chrome, Edge, Vivaldi, Opera GX and Brave** (no store account needed). Download `ShowdownBrowserExtentionUI.zip` from the public release [extension-latest](https://github.com/doomAWL2/PokemonShowdownNative/releases/tag/extension-latest) or from the Actions artifact, unzip it, turn on Developer mode on your browser's extensions page and click **Load unpacked**. Then open https://play.pokemonshowdown.com/beta once to use the new Showdown client with the full sidebar layout. See [extension/README.md](extension/README.md) for details and limits.

## Features (v1.9.0)

- **Game arenas and battle cards (v1.6.0–v1.9.0).** With 3D sprites on, battles take place in one of 14 arenas: eight *Pokémon Sword and Shield* stadiums and six outdoor places (route, lake, forest, snow valley, canyon, cave). The battle's backdrop picks a group and the arena is random inside it. The 3D models stand upright on the ground line of the picture, seen from a camera above them, with a soft shadow under them. Each sprite has a canvas with room around its 2D sprite box, and the camera is fitted to the model's projected outline, so moving poses (mane, tail, wings, attacks) are not cut off (v1.9.0). The player and opponent cards show a "YOUR TEAM" / "OPPONENT" label, a framed trainer portrait and the team in a 2 × 3 slot grid; doubles and FFA cards are compact.
- **3D battle sprites (v1.5.0).** Battles show animated 3D models (Scarlet/Violet and Legends: Z-A, including the new Mega Evolutions) instead of the animated GIFs, with a front or back view that follows the battle scene. Normal and shiny sprites both use models (984 species and forms have a shiny model; the few without one keep the shiny GIF). Each model plays its idle loop, its melee or ranged attack when it uses a move, and its hit reaction when it takes damage; models are sized to fill the sprite box from their battle idle pose, and damage text draws above them. The pack covers 997 Showdown species and forms; Pokémon without a model (Gigantamax forms, some older species) keep their normal GIF sprite, and a model that fails to load falls back to the GIF too. Turn it off in **Settings → Battle → 3D battle sprites**. Source and conversion notes: `vendor/pokemon3d/README.md`.
- **Sidebar and battle layout (v0.5.0–v0.5.1).** Hide and show the sidebar with the button in the sidebar header (the choice is remembered). In battles, the stage can grow up to 1.55× its base size, the move and switch deck is a little more compact so it fits without a scrollbar, and the battle chat fills the full-height right column. Battle rooms in the sidebar show the format badge above the player names.
- **Update popup and version switcher.** The app checks GitHub for a newer release at start and offers **Update now** or **Not now**. Settings → Updates keeps the available update and lists every release, so you can install an older or newer version. Since v0.5.3, **Update now** downloads the update in the background with a download bar, runs the setup silently, restarts the app, and shows the change log with a **Close** button. If Windows asks for admin rights (UAC), choose **Yes**.
- **Online and login.** Connects directly to the Showdown game server and sends login server queries through a Rust proxy with saved cookies, so login works from the app.
- **New layout.** Left app sidebar, Home dashboard with Quick Battle hero and action tiles, battle command deck, modern chat feed and composer, and a clean geometric background. Sharp dark and light themes. Switch theme from Settings or the client's Options. The choice is saved.
- **Showdex built in (v1.0.0).** Showdex v1.4.2 (damage calculator, Honkdex, Notedex, Teamdex) loads inside the desktop app. Open it from the floating **Showdex** tab on the right edge of the window or with **Alt+S**; it opens on start only when you turn that on. Showdex's telemetry is off. Source and changes: `vendor/showdex/`.
- **Settings with categories.** Appearance (theme, UI zoom, reduce motion, compact chat, start in fullscreen), Audio (mute, music, effects, notifications), Battle (hover stats, 3D battle sprites), Chat (compact chat, hide user list), Showdex (Showdex on/off, Showdex tab, open at start, calculator in battles), Updates and About (reset all settings).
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
- 3D battle sprites need WebGL. The 3D models are bundled with the app (about 500 MB for the normal and shiny packs). Each model keeps four short clips (idle, melee attack, ranged attack, hit) with trimmed keyframes and 320 px WebP textures.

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
| `scripts/` | `prepare-dist.mjs` (writes the entry page), `native-shell.js`/`native-shell.css` (layout shell and Home dashboard), `native-ui.js`/`native-ui.css` (Pokédex, type chart, settings, updates, hover stats, fullscreen toggle), `native-3d.js` (3D battle sprites), and `native-bootstrap.js` (theme sync) |
| `vendor/showdex/` | Showdex v1.4.2 standalone build (AGPL-3.0) copied to `/showdex` by `scripts/prepare-dist.mjs`; see `README-native.md` there |
| `vendor/pokemon3d/` | 3D battle model pack (`*.glb`, `manifest.json`, `manifest-shiny.json`), copied to `/native/pokemon3d` by `scripts/prepare-dist.mjs`; see `README.md` there |
| `vendor/three/` | three.js r170 (MIT) with `GLTFLoader`, `DRACOLoader` and the Draco decoder, copied to `/native/three` |
| `CHANGELOG.md` | Full change log for every release |
| `docs/` | Images used in this README |
| `.github/workflows/release.yml` | Windows build and release |

## Credits and licence

The Pokémon Showdown client is by Guangcong Luo (Zarel) and contributors, AGPL-3.0. See `UPSTREAM-README.md`. Showdex is by doshidak and contributors, AGPL-3.0 (https://github.com/doshidak/showdex). three.js is by three.js authors, MIT. 3D models are converted from the Scarlet/Violet and Legends: Z-A models published on nostalgia64.com (free for educational use). Pokémon is a trademark of Nintendo, Game Freak, and Creatures Inc.
