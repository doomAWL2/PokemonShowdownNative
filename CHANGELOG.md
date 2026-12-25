# Changelog

All notable changes to Pokémon Showdown! Native. The format follows [Keep a Changelog](https://keepachangelog.com/), and versions use [Semantic Versioning](https://semver.org/).

## [1.5.0] - 2026-12-25

The 1.5.0–2.0.0 release line (3D battle sprites, the fullscreen battle screen and custom arena pictures) is replaced. This release goes back to the classic battle layout with 2D animated sprites and the normal Pokémon Showdown battlefield (original backdrops, camera and Pokémon positions), and gives the Pokémon HP bars, the battle team display and the ball hover info the app's style.

### Added
- **Reworked battle HP bars.** Showdown's own stat bars (`.statbar`) are restyled in `scripts/native-ui.css`: a dark glass panel with the side colour strip (red for your side, light red for the opponent), the name and level, a flat HP bar (green, yellow or red), the HP percentage in a badge in the panel corner, and flat labels for status and stat changes. The bars keep Showdown's own `left`/`top` values and 150 px HP scale; no sprite, field or backdrop is changed.
- **Status, stat changes and every other condition on their own line.** The status chips now sit on a new line under the name in singles, doubles and FFA, and wrap inside the panel. Showdown's `.status` holds everything on a Pokémon: the status condition (BRN, PAR, ...), every stat change (2× Atk, 0.67× Spe) and every volatile, turn and move condition it tracks, such as Charged (Bellibolt's Electromorphosis), Confused, Leech Seed, Taunt or Trapped. `polishStatusChips` turns Showdown's raw `[[charged]]` tags into readable names. In doubles and FFA `restructureStatbars` puts the name and the HP badge in a header row (the name is never cut with `...`), the chips on the next line and the HP track below; `layoutDoublesBars` moves the lower bar of each side down with a transform (per side, only as far as the upper bar needs) when the upper bar grows, so stacked bars never cover each other.
- **Team ball HUD inside the battle.** The big side cards are replaced by a row of small Poké Balls on the battle field: your team at the bottom-left, the opponent's at the top-right. The balls show the team size with a bigger gap between ball 3 and ball 4: red/white for a healthy Pokémon, yellow for a status condition (stays yellow after a switch), grey for a fainted Pokémon; empty team slots are hidden. `layoutTeamHud` wraps the two Showdown icon groups in one `.psn-ballrow` pill and the trainer name is its own small pill under the balls, as wide as the name needs (never cut with `...`). `tagTeamHud` in `scripts/native-ui.js` reads the battle data for the ball colour, the tooltip text and the hover card: your own team always resolves from the near side of the battle data, so your own balls never say *Not revealed*; opponent slots resolve from Showdown's tooltip index or say *Not revealed* (or *Unrevealed Illusion user*). Hovering the trainer name shows the trainer avatar.
- **Ball hover card.** Hovering a ball shows the native hover card with the Pokémon inside: sprite, types, current HP bar and percentage, status, every stat change and condition, Ability / Item / Tera type / known moves, and current stats (your own team, from the battle request) or base stats (opponents). The card has an opaque background (`--psn-panel`), so battle UI under it does not show through.
- **Battle HUD rescan.** `refreshBattleHuds` now finds every `.ps-room .innerbattle` and `enhanceBattleRoom` in `scripts/native-shell.js` calls `refreshBattleBars` when it marks a room as a battle room, so the balls and bars are tagged even when the battle DOM appears before the room class.
- **Bigger battle stage, smaller chat column.** `chooseBattleLayout` (`play.pokemonshowdown.com/src/client-main.ts`) lets the stage grow up to 1.75× in the native shell and reserves 210 px for the chat column and 350 px for the move deck (was 260 px and 400 px), so the field is wider to the right and the chat narrower. The command-deck sizes in `scripts/native-shell.css` are a little tighter to fit under the larger stage.
- **No clipped last chat line.** The battle chat log ends exactly at the top of the chat input, with a small gap under the last line. `scripts/native-shell.js` measures the input (`--psn-chat-input-h`) and `scripts/native-shell.css` uses it for the log bottom.
- **Hover cards and Pokédex sprites for new forms.** `spriteIdOf` in `scripts/native-ui.js` builds the sprite id like Showdown's own `Dex.species` (Rapidash-Galar → `rapidash-galar`, Charizard-Mega-X → `charizard-megax`, Charizard-Gmax → `charizard-gmax`, Totem forms drop the suffix), and a form without a sprite of its own falls back to its base species sprite.
- Native scripts and styles in the app page carry a cache token that changes with each build.

### Removed
- **3D battle sprites**: the model pack `vendor/pokemon3d/`, three.js `vendor/three/`, `scripts/native-3d.js`, the 3D battle sprites setting (`threeDSprites` in `settings.json` and `three_d_sprites` in the Rust settings). Battles use Showdown's 2D animated sprites again.
- **Fullscreen battle screen**: `scripts/native-battle.js`, the fullscreen battle setting, the battle HUD and the fullscreen move deck. Battles use the classic side-by-side layout with the chat column again.
- **Custom battle arenas**: `scripts/native-arenas.js` and the stadium pictures (`vendor/arenas/`). Battles use Showdown's original backdrops, camera and Pokémon positions again.

### Changed
- `extension/manifest.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` and `src-tauri/tauri.conf.json` are back at version `1.5.0`. An installed 2.0.0 updates to it from **Settings → Updates → Install this version**.
- `scripts/prepare-dist.mjs` copies the native scripts and styles and removes old 3D, battle and arena files from the client folder.

## [1.0.0] - 2026-12-24

### Added
- **Showdex is built into the desktop app.** Showdex v1.4.2 (the damage calculator and battle helper by doshidak, AGPL-3.0) ships as a standalone build in `vendor/showdex/` and loads from `/showdex/main.js`, added to the app page by `scripts/prepare-dist.mjs`. Hellodex, Calcdex (battle calculator), Honkdex (out-of-battle calculator), Notedex and Teamdex work inside the app. Showdex's telemetry (Teledex) and the Devdex panel are turned off in this build; the changes are listed in `vendor/showdex/README-native.md` and `showdex-native.patch`.
- **Showdex tab.** A small floating **Showdex** tab sits on the right edge of the window (not in the tools dock). Click it, or press **Alt+S**, to open the Showdex page (Hellodex). Showdex no longer opens on its own at start: the app sets `window.__PSN_SHOWDEX_AUTOOPEN__` from the new **Open Showdex at start** setting (off by default).
- **Settings → Showdex.** New category with: **Showdex** (load Showdex; off hides the tab and loads nothing), **Showdex tab** (show or hide the floating tab), **Open Showdex at start**, **Calculator in battles** (Showdex's Calcdex in battles; writes Showdex's own `calcdex.openOnStart` value in its IndexedDB settings), **Open Showdex** and **Showdex on GitHub** buttons. Changes that Showdex reads at start reload the app once.
- **Start in fullscreen** (Settings → Appearance). The app window opens in fullscreen at every start (`start_fullscreen` in `settings.json`; the Rust shell calls `set_fullscreen(true)` after the window is built).
- **Hide user list** (Settings → Chat). Hides the user list on the left of chat rooms and gives the chat the full width.
- **Reset all settings** (Settings → About). Sets every app setting back to its default and reloads the app. Showdex's own settings are not changed.
- Keyboard shortcut **Alt+S** to open Showdex.

### Changed
- New native settings in `settings.json` (all optional, old files keep working): `startFullscreen`, `hideUserlist`, `showdexEnabled`, `showdexButton`, `showdexOpenAtStart`, `showdexBattleCalc`.
- `open_url` in the Rust shell now also allows the Showdex GitHub page.
- `scripts/prepare-dist.mjs` copies `vendor/showdex/` to `play.pokemonshowdown.com/showdex/` and adds the Work Sans and Fira Code font links used by Showdex.
- Browser extension: the Showdex settings category and tab are hidden (the extension does not embed Showdex).
- Version bumped to `1.0.0` in `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.lock` and `extension/manifest.json`.

## [0.5.3] - 2026-12-23

### Changed
- **Updates run in the background.** **Update now** (and **Install this version** in Settings → Updates) streams the Windows setup in the background, shows a download bar at the bottom of the app with the progress (percent, downloaded size and total size), runs the setup silently with no installer windows or Next clicks, then closes and starts the updated app by itself. If Windows asks for admin rights (UAC), choose **Yes**.
- **Update log after the restart.** When the updated app opens, it shows the change log of the new version (old version → new version, release date, release notes) with a **Close** button. The Escape key and a click outside the window close it too.
- The installer is started with `/S /NS /R`: silent, shortcuts stay as they are, and the app starts again when the install finishes. The release info is saved in `pending-update.json` and read once by the new version.
- New Rust commands `update_status` (download progress for the bar) and `pending_update` (change log of the last update). `install_release` now streams the download and reports progress while it runs.
- Settings → Updates hint text now describes the new update flow.
- Version bumped to `0.5.3` in `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.lock`.

## [0.5.2] - 2026-12-23

### Removed
- **Drag-to-resize battle bar.** The drag handle above the moves and switch panel is removed, together with its settings card (**Reset battle bar size**), the saved height (`psn_battle_controls_height`) and related CSS. The battle controls now always use the fixed, fitting layout from v0.5.1. Any saved height is cleared on start.
- Version bumped to `0.5.2` in `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.lock`.

## [0.5.1] - 2026-12-23

### Changed
- **Battle chat is the full-height right column again.** The compact corner chat box and its **Chat** toggle from v0.5.0 are removed. The battle log and its input fill the whole right column beside the battle, and the spectator buttons (user count, Battle options) sit at the top of that column.
- **Battle column is a little wider and the command deck fits.** In the native app the battle stage can now scale up to 1.55× (992 px wide on large windows) and the layout reserves 260 px for the chat column and 400 px below the stage for the command deck. The deck is slightly more compact (smaller gaps, 62 px move tiles, 42 px switch cards, tighter paddings), the controls stretch to the column width, and the container hides horizontal overflow, so the switch cards no longer get clipped by a scrollbar.
- Version bumped to `0.5.1` in `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.lock`.

## [0.5.0] - 2026-12-23

### Added
- **Hide sidebar** button in the sidebar brand block. When the sidebar is hidden, a small button at the top-left brings it back. The choice is saved in `localStorage` (`psn_sidebar_collapsed`).
- **Compact corner chat in battles.** In wide battle rooms, the battle log and its input become a small box in the bottom-right corner (320 × 236 px, smaller text), like a Roblox-style chat box. A **Chat** button above the box hides and shows it. The battle log no longer takes the full right side, so the chat box stays out of the battle stage.
- **Test sound** button in Settings → Audio, and a test sound plays when the Notifications volume slider moves.
- `syncLiveAudio()` in `scripts/native-ui.js`: keeps music that is already playing in step with the volume sliders and the mute toggle.

### Changed
- **Bigger battle stage in the native app.** `chooseBattleLayout` (`play.pokemonshowdown.com/src/client-main.ts`) now lets the 640×360 battle frame scale up to 1.5× in the native shell. In wide rooms (980 px or more) it reserves 330 px on the right for the corner chat and 410 px below the stage for the command deck, but never shrinks below the old size (the room scrolls instead).
- Battle room rows in the sidebar show the format badge on its own line above the player names, instead of the format text spilling into the title.
- The content top bar (`.mini-header`) has left padding, so the Home icon no longer sits against the sidebar edge.
- Version bumped to `0.5.0` in `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.lock`.

### Fixed
- **HP bars in switch cards are full at full HP.** The fill width is now a percentage of the track (`panel-battle.tsx`) instead of a fixed 92 px, so a full-HP bar fills the whole green track.
- **Audio settings now take effect on music that is already playing.** `BattleBGM.actuallyResume` (`battle-sound.ts`) now updates the track volume before its early return, so moving the Music volume slider or Mute changes the live music.
- Clicking **Test sound** when muted or with Notifications at 0% now says so instead of doing nothing.

## [0.4.1] - 2026-12-23

### Fixed
- **Update now** no longer fails with `Could not start the installer: The requested operation requires elevation. (os error 740)`. The Windows installer needs admin rights, so when the app is not elevated it is now started through a UAC prompt (`Start-Process -Verb RunAs`). If the UAC prompt is cancelled or refused, the app shows the reason and stays open. When the app already has admin rights, the installer starts directly as before.
- Version bumped to `0.4.1` in `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.lock`.

## [0.4.0] - 2026-12-23

### Added
- Pokédex data overhaul from Pokémon Database and Pokémon Showdown:
  - General info from Pokémon Database: species category, latest Pokédex entries with game labels, EV yield, catch rate, base friendship, growth rate, egg cycles and gender.
  - Moves learned per generation from Pokémon Database (`/pokedex/<name>/moves/<gen>`), grouped into Level up, TM/HM, Egg moves, Tutor and Other, with type, category, power, accuracy, PP and the Showdown move description. Falls back to the bundled Showdown learnsets when Pokémon Database is unavailable.
  - Ability descriptions from Pokémon Showdown text data (per-generation where available); Gen 1 shows that abilities did not exist.
  - Generation selector in the Pokédex that follows the battle format selected on Home by default (for example `[Gen 9] Ubers` or `[Gen 1] OU`) or can be set to Gen 1–9 manually. The selected format and the species tier are shown, with a note for Ubers-like formats.
  - Gen-aware type matchups (no Dark/Steel in Gen 1, no Fairy before Gen 6, Steel resists Dark/Ghost in Gen 2–5, Gen 1 Bug/Poison/Ghost quirks). The Type chart overlay has the same generation selector.
  - Sprites from Pokémon Database (static Home sprites and Scarlet/Violet list icons) with animated Showdown sprites for every species and form; an Animated/Static toggle in the detail view.
- In-app **Fullscreen** button in the Tools dock (`toggle_fullscreen` command), plus F11, Ctrl + / Ctrl − / Ctrl 0 zoom and F5 / Ctrl R reload shortcuts.
- Rust command `pokedex_fetch` to fetch allowed Pokémon Database / Showdown dex pages for the Pokédex overlay (CORS-free).
- `scripts/prepare-dist.mjs` now writes `data/native-abilities.js` and `data/native-moves.js` with ability and move descriptions from the Showdown server text data.

### Changed
- Removed the native menu bar (File, View, Go, Help) and all menu code from the Rust shell, including menu theme check items and menu handling.
- Version bumped to `0.4.0` in `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.

## [0.3.0] - 2026-12-23

### Added
- Update popup at start (`#psn-update-popup`): compares the newest stable GitHub release with the app version, shows the version change, release name, date and short notes, with **Update now** (downloads and starts the installer) and **Not now** (saves the dismissed version). The update stays visible in Settings → Updates after **Not now**.
- Version switcher in Settings → Updates: lists every GitHub release with **Install this version**, **Portable zip** and **Release page** buttons, plus a current-version marker and a **Reinstall current version** option.
- Rust commands `check_updates` (GitHub releases list), `install_release` (downloads `PokemonShowdown-Setup-x64.exe` to the temp folder, starts it and closes the app), `open_url` (opens allowed GitHub/Showdown links), `get_native_settings` and `save_native_settings`.
- Native settings stored in `settings.json`: `autoCheckUpdates`, `dismissedVersion`, `hoverStats`, `reduceMotion`, `compactChat`, `uiZoom` (clamped 70–160).
- Settings sub-navigation with categories: Appearance, Audio, Battle, Chat, Updates and About.
- Appearance settings: theme, UI zoom slider, reduce-motion toggle and compact-chat toggle.
- Audio settings: mute, music volume, effects volume, notifications volume and the full sound panel button.
- Battle settings: hover stats toggle and battle bar reset; Chat settings: compact chat and a client options shortcut.
- Update badge dot on the Settings dock button and Settings category when an update is available.
- Native menu item **Help → Check for updates**.
- Full layout shell (`scripts/native-shell.js`, `scripts/native-shell.css`): forces the client's vertical-tab mode and styles it as a left app sidebar with brand block, navigation rows, tools dock and account card; Home bento dashboard with Quick Battle hero, action tiles, chat and news cards; new battle command deck with a 2×2 move grid and switch sprite cards; new chat feed/composer/userlist styling; clean geometric canvas instead of the old wallpaper.

### Changed
- Release titles on GitHub now use the format `vX.Y.Z - Pokémon Showdown! Native`.
- `scripts/prepare-dist.mjs` copies and loads the new shell script and stylesheet before the native UI script.
- Version bumped to `0.3.0` in `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.
- The Rust shell passes the full settings object in `window.__PSNATIVE__.settings` at startup.
- `apply_theme` now keeps the other saved settings instead of resetting them.

### Fixed
- Theme changes from the menu no longer overwrite other app settings.
- Update checks fail silently at startup, and show the error only in Settings → Updates.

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
