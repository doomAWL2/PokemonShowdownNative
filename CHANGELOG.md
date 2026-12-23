# Changelog

All notable changes to Pokémon Showdown! Native. The format follows [Keep a Changelog](https://keepachangelog.com/), and versions use [Semantic Versioning](https://semver.org/).

## [0.2.0] - 2026-12-23

### Added
- Native connection fix: the client now skips the website cross-origin iframe handshake when it runs inside the app and connects directly to the Showdown server (`src/client-connection.ts`).
- Native login proxy in Rust (`login_query` command) that posts login server queries to `https://play.pokemonshowdown.com/~~<server>/action.php` with persistent cookie storage (`login-cookies.json`).
- Complete dark and light theme rewrite in `style/native-theme.css`: sharp geometric surfaces, notched tabs, accent stripes, type-coloured move buttons, restyled chat, user list, battle log, teambuilder, ladder, popups, buttons and inputs.
- Pokédex overlay: species search, sprites, types, base stats with bars, abilities, evolution chain, tier, measurements and type matchups.
- Type chart overlay: full 18×18 attacking vs defending grid with 2× / ½× / 0× colouring and type-coloured headers.
- Settings overlay: dark/light switch, mute, music volume slider, effects volume slider, shortcut to the client sound panel, battle bar reset and About section.
- Header quick dock with buttons for Pokédex, Type chart and Settings.
- Battle hover card: hovering a Pokémon in a battle shows types, abilities and base stats.
- Resizable battle controls ("battle bar"): draggable handle above the move and switch buttons, saved height in `localStorage`.
- Native menu entries: Teambuilder, Pokédex, Type chart, Settings, Changelog, Music & sound, Ladder, Main menu, theme switch, zoom and reload.
- Version, portable mode and platform values are passed to the page by the Rust shell.
- Release notes file for v0.2.0 and this full changelog; release workflow attaches `CHANGELOG.md` next to the installer and portable zip and uses the release notes file as the release body.

### Changed
- `scripts/prepare-dist.mjs` now copies `native-ui.js` and `native-ui.css` into the client and loads them before the theme bootstrap.
- `scripts/native-bootstrap.js` keeps theme sync and now refreshes the battle bar state when the client is ready and on window resize.
- Version bumped to `0.2.0` in `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.
- Rust dependencies added: `reqwest` (cookies + rustls), `reqwest_cookie_store`, `cookie_store`.
- README updated to describe the new features and the remaining limits.
- Zoom is clamped between 50% and 200%.

### Fixed
- App started offline: the Showdown client waited forever for the website cross-origin handshake (`PSStorage.init`) before it opened the game connection.
- Login did not work outside the website origin; login server queries now go through the Rust proxy.
- Move and switch Pokémon icons use the live `pokedex-mini` sprite data and display correctly in the battle bar.
- Menu shortcuts no longer clash between Settings and Music & sound.

## [0.1.0] - 2026-12-23

### Added
- Initial Tauri (Rust) Windows desktop shell around the official Pokémon Showdown client.
- NSIS installer with install folder choice, Start Menu shortcut (on by default), optional desktop shortcut and dark/light theme choice (dark default).
- Portable zip with a `portable` marker file; settings are saved next to the exe.
- Native menu: Teambuilder/Pokédex, Ladder, Music & sound, zoom, reload, dark/light theme, source code and website links.
- First-pass flat theme (`style/native-theme.css`) and theme bootstrap (`scripts/native-bootstrap.js`).
- GitHub Actions Windows workflow that builds the installer and portable zip and publishes a release on version tags.
- LF line-ending rules and tracked client `caches` folder so the Windows build can compile the client.
