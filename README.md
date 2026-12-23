# Pokémon Showdown! Native

A native Windows desktop app for Pokémon Showdown!, built with [Tauri](https://tauri.app) (Rust) around the official open-source Showdown client.

The app is a Rust shell (small, fast, no bundled browser) around the Showdown web client, which is licensed **AGPL-3.0**. This project is therefore also AGPL-3.0. Any modified version you distribute must be published under the same license.

## Download

Each release has two files:

- **PokemonShowdown-Setup-x64.exe**: the installer. It lets you choose the install folder, has a Start Menu shortcut (on by default), an optional desktop shortcut, and a choice of dark or light theme (dark by default).
- **PokemonShowdown-Portable-x64.zip**: no installer. Unzip anywhere and run `Pokemon Showdown.exe`. Settings are saved in that folder.

Requires Microsoft Edge WebView2, which is included in Windows 10 and 11. The installer downloads it if it's missing.

See [CHANGELOG.md](CHANGELOG.md) for every change, and the release notes for a short summary of each release.

## Features (v0.2.0)

- **Online and login.** Connects directly to the Showdown game server and sends login server queries through a Rust proxy with saved cookies, so login works from the app.
- **New interface.** Sharp, shaped design in dark and light themes for the header, room tabs, main menu, chat, battle screen, move and switch buttons, teambuilder, ladder, popups and inputs. Switch theme from **View** in the menu, the Settings window, or the client's Options. The choice is saved.
- **Pokédex popup.** Search species, view sprites, types, base stats, abilities, evolution chain and type matchups.
- **Type chart.** Built-in 18×18 attacking/defending type chart.
- **Settings window.** Theme, mute, music volume slider, effects volume slider, sound panel shortcut, battle bar reset and About.
- **Resizable battle bar.** Drag the handle above the move and switch buttons; the height is remembered.
- **Hover stats.** Hover a Pokémon in a battle to see types, abilities and base stats.
- **Everything the official client does:** chat rooms, battles, teambuilder, ladder, tournaments, replays, and the client's own sound panel and type chart.
- **Native menu:** Teambuilder, Pokédex, Type chart, Ladder, Music & sound, Settings, theme switch, zoom, reload, Changelog, source code and website links.

### Known limits

- The Windows build is compiled in GitHub Actions; this release was built and checked on Linux only. Live login and battles were checked against the live server in a browser with the native flag, but not inside the packaged Windows app.
- The icon is based on a 32×32 source, so it looks soft at large sizes.
- Sprites and animated sprite data load from the live Showdown servers at runtime, so the app needs internet access.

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
| `src-tauri/` | The Rust shell: window, menu, saved settings, login proxy, installer config |
| `src-tauri/nsis/hooks.nsh` | Installer page with the desktop-shortcut and theme choices |
| `scripts/` | `prepare-dist.mjs` (writes the entry page), `native-ui.js`/`native-ui.css` (Pokédex, type chart, settings, hover stats, battle bar), and `native-bootstrap.js` (theme sync) |
| `CHANGELOG.md` | Full change log for every release |
| `.github/workflows/release.yml` | Windows build and release |

## Credits and licence

The Pokémon Showdown client is by Guangcong Luo (Zarel) and contributors, AGPL-3.0. See `UPSTREAM-README.md`. Pokémon is a trademark of Nintendo, Game Freak, and Creatures Inc.
