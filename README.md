# Pokémon Showdown! Native

A native Windows desktop app for Pokémon Showdown!, built with [Tauri](https://tauri.app) (Rust) around the official open-source Showdown client.

The app is a Rust shell (small, fast, no bundled browser) around the Showdown web client, which is licensed **AGPL-3.0**. This project is therefore also AGPL-3.0. Any modified version you distribute must be published under the same license.

## Download

Each release has two files:

- **PokemonShowdown-Setup-x64.exe**: the installer. It lets you choose the install folder, has a Start Menu shortcut (on by default), an optional desktop shortcut, and a choice of dark or light theme (dark by default).
- **PokemonShowdown-Portable-x64.zip**: no installer. Unzip anywhere and run `Pokemon Showdown.exe`. Settings are saved in that folder.

Requires Microsoft Edge WebView2, which is included in Windows 10 and 11. The installer downloads it if it's missing.

## Status

**Working in this release**

- Native window, menu bar, and taskbar icon.
- Dark mode by default, with light mode. Switch from **View** in the menu, or from the client's Options. Your choice is saved.
- Installer and portable build.
- Native menu: Teambuilder and Pokédex, Ladder, Music and sound, zoom, reload.
- Everything the official client does: chat rooms, battles, teambuilder, ladder, tournaments, replays, and the type chart.

**Not finished yet**

- **Layout redesign.** This release changes colours, surfaces, and corner radii. The layout is still the classic Showdown layout. The redesign is the next big step.
- **Dedicated Pokédex popup.** The Pokédex currently opens the Teambuilder's search.
- **Resizable battle bar.** Not built yet.
- **Hover stats and music sliders.** These come from the official client. They are present but not yet restyled.
- **Login and popup windows.** Not tested against the live server in this release.
- **Windows testing.** This release has been compiled and launched on Linux only. The first real Windows build happens in GitHub Actions.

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

Pushing a tag such as `v0.1.0` runs `.github/workflows/release.yml` on Windows. It builds the installer and the portable zip, then attaches both to a GitHub Release.

## Layout

| Path | What it is |
| --- | --- |
| `play.pokemonshowdown.com/` | The Showdown client (upstream source, plus `style/native-theme.css`) |
| `src-tauri/` | The Rust shell: window, menu, saved settings, installer config |
| `src-tauri/nsis/hooks.nsh` | Installer page with the desktop-shortcut and theme choices |
| `scripts/` | `prepare-dist.mjs` (writes the entry page) and `native-bootstrap.js` (keeps the theme in sync) |
| `.github/workflows/release.yml` | Windows build and release |

## Credits and licence

The Pokémon Showdown client is by Guangcong Luo (Zarel) and contributors, AGPL-3.0. See `UPSTREAM-README.md`. Pokémon is a trademark of Nintendo, Game Freak, and Creatures Inc.
