# Pokémon Showdown! Native

A native Windows desktop app for Pokémon Showdown!, built with [Tauri](https://tauri.app) (Rust) around the official open-source Showdown client.

The app is a Rust shell (small, fast, no bundled browser) around the Showdown web client, which is licensed **AGPL-3.0**. This project is therefore also AGPL-3.0. Any modified version you distribute must be published under the same license.

![Fullscreen battle: Charizard and Snorlax on the Hulbury Stadium pitch, flat dark HP panels, team pokéball row and the fight menu](docs/v2.0-battle.webp)

## New in v2.0.0: fullscreen battle overhaul

- **Fullscreen battle screen.** A battle fills the whole window now: no sidebar and no chat column, and the stage scaled up until it covers the window, so there are no black bars. Two small buttons in the top-left corner open the rooms/menu sidebar and the battle log as drawers over the battle; Esc or a click on the backdrop closes them. **Settings → Battle → Fullscreen battle** turns it off for the classic side-by-side layout with chat.
- **HP panels, team rows and trainer names in the native style.** Flat, dark, angular HP panels like the classic native battle UI in the bottom-left (you) and top-right (opponent), with name, ♂/♀, Lv., HP bar, `hp/maxhp` and a status chip. Doubles and FFA stack the extra panels. Trainer cards are a flat row with a trainer name chip and pokéball tiles: hover a tile to see the Pokémon inside when it is revealed (animated sprite, name, level, types, HP bar and numbers, status, item) or an "Unrevealed Pokémon" card; hover a trainer name to see the avatar in a popup.
- **Fight menu in the classic command-deck style.** Only the move menu is shown (plus its Battle / Switch tabs): a 2 × 2 grid of flat, angular, type-coloured move tiles with type and PP, the gimmick button of the format (Dynamax, Mega, Z, Tera, Ultra Burst) and the Switch list. The replay command deck and the extra prompts are hidden.
- **Sword/Shield stadium arenas.** Real Pokémon Sword/Shield stadium screenshots (Wyndon, Turffield, Hulbury, Motostoke, Ballonlea, Circhester, Hammerlocke, Standard), picked by the battle's backdrop group and scaled to cover the stage. The code-drawn stadium is gone.
- **One 3D field, one camera.** All Pokémon share one camera, positioned so its horizon lies on the horizon of the stadium picture. The player's Pokémon stands left of centre in back view, the opponent right of centre in front view, and they face each other: the opponent turns toward the player's Pokémon, the player's Pokémon turns its head toward the opponent. Sizes follow from real height and distance, wide Pokémon are scaled down, and each shadow is built from the model's own ground points on the pitch plane. Doubles partners stand side by side at 80 % scale.
- **2D fallback still works.** Pokémon without a 3D model (and all sprites with 3D off) keep their GIF sprite, placed on the near / far ground line in the same slots and shrunk to the 3D model size.

Models: [vendor/pokemon3d/README.md](vendor/pokemon3d/README.md).

## Download

Each release has two files:

- **PokemonShowdown-Setup-x64.exe**: the installer. It lets you choose the install folder, has a Start Menu shortcut (on by default), an optional desktop shortcut, and a choice of dark or light theme (dark by default).
- **PokemonShowdown-Portable-x64.zip**: no installer. Unzip anywhere and run `Pokemon Showdown.exe`. Settings are saved in that folder.

Requires Microsoft Edge WebView2, which is included in Windows 10 and 11. The installer downloads it if it's missing.

See [CHANGELOG.md](CHANGELOG.md) for every change, and the release notes for a short summary of each release.

## Browser extension (free download)

The same look and tools are also available as a Chromium browser extension for **Chrome, Edge, Vivaldi, Opera GX and Brave** (no store account needed). Download `ShowdownBrowserExtentionUI.zip` from the public release [extension-latest](https://github.com/doomAWL2/PokemonShowdownNative/releases/tag/extension-latest) or from the Actions artifact, unzip it, turn on Developer mode on your browser's extensions page and click **Load unpacked**. Then open https://play.pokemonshowdown.com/beta once to use the new Showdown client with the full sidebar layout. See [extension/README.md](extension/README.md) for details and limits.

## Features (v2.0.0)

- **Fullscreen battle UI (v2.0.0).** Battles run on a fullscreen screen: the stage covers the window (no black bars) over a real Pokémon Sword/Shield stadium screenshot picked by the battle's backdrop group. Flat, dark, angular HP panels sit bottom-left and top-right (doubles stack them), the teams show as pokéball rows with hover cards (revealed Pokémon or trainer avatar), and the fight menu sits bottom-right in the classic command-deck style: flat type-coloured move tiles with PP, the Switch list and the gimmick button of the format (Dynamax, Mega, Z, Tera, Ultra Burst). The sidebar and battle log open as drawers from two small corner buttons. One shared camera gives every Pokémon the same perspective as the stadium: the near Pokémon stands left of centre in back view and the opponent right of centre in front view, turned toward each other; doubles partners stand side by side. Pokémon without a 3D model keep their GIF sprite, placed on the same near / far ground lines.
- **3D battle sprites (v1.5.0–v2.0.0).** Battles show animated 3D models (Scarlet/Violet and Legends: Z-A, including the new Mega Evolutions) instead of the animated GIFs, with a front or back view that follows the battle scene. Normal and shiny sprites both use models (984 species and forms have a shiny model; the few without one keep the shiny GIF). Each model plays its idle loop, its melee or ranged attack when it uses a move, and its hit reaction when it takes damage. The camera is fitted to the model's projected outline over its idle and move poses, so the outline sits centred with its feet on the ground line and every move stays inside the fullscreen field; models are sized from their real height. The pack covers 997 Showdown species and forms; Pokémon without a model (Gigantamax forms, some older species) keep their normal GIF sprite, and a model that fails to load falls back to the GIF too. Turn it off in **Settings → Battle → 3D battle sprites**. Source and conversion notes: `vendor/pokemon3d/README.md`.
- **Sidebar and battle layout (v0.5.0–v0.5.1).** Hide and show the sidebar with the button in the sidebar header (the choice is remembered). In battles, the stage can grow up to 1.55× its base size, the move and switch deck is a little more compact so it fits without a scrollbar, and the battle chat fills the full-height right column. Battle rooms in the sidebar show the format badge above the player names.
- **Update popup and version switcher.** The app checks GitHub for a newer release at start and offers **Update now** or **Not now**. Settings → Updates keeps the available update and lists every release, so you can install an older or newer version. Since v0.5.3, **Update now** downloads the update in the background with a download bar, runs the setup silently, restarts the app, and shows the change log with a **Close** button. If Windows asks for admin rights (UAC), choose **Yes**.
- **Online and login.** Connects directly to the Showdown game server and sends login server queries through a Rust proxy with saved cookies, so login works from the app.
- **New layout.** Left app sidebar, Home dashboard with Quick Battle hero and action tiles, battle command deck, modern chat feed and composer, and a clean geometric background. Sharp dark and light themes. Switch theme from Settings or the client's Options. The choice is saved.
- **Showdex built in (v1.0.0).** Showdex v1.4.2 (damage calculator, Honkdex, Notedex, Teamdex) loads inside the desktop app. Open it from the floating **Showdex** tab on the right edge of the window or with **Alt+S**; it opens on start only when you turn that on. Showdex's telemetry is off. Source and changes: `vendor/showdex/`.
- **Settings with categories.** Appearance (theme, UI zoom, reduce motion, compact chat, start in fullscreen), Audio (mute, music, effects, notifications), Battle (hover stats, 3D battle sprites, fullscreen battle), Chat (compact chat, hide user list), Showdex (Showdex on/off, Showdex tab, open at start, calculator in battles), Updates and About (reset all settings).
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
