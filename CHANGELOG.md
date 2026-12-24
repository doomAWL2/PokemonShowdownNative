# Changelog

All notable changes to Pokémon Showdown! Native. The format follows [Keep a Changelog](https://keepachangelog.com/), and versions use [Semantic Versioning](https://semver.org/).

## [2.0.0] - 2026-12-24

### Added
- **Fullscreen battle screen.** When a battle is on screen, the battle fills the whole window: no sidebar, no chat column, and the stage scaled up until it covers the window, so there are no black bars. Two small buttons in the top-left corner open the app sidebar (rooms and menu) and the battle log as drawers over the battle; Esc or a click on the backdrop closes them. The setting **Settings → Battle → Fullscreen battle** turns it off and brings back the classic side-by-side layout with chat.
- **HP panels, team rows and trainer names in the native style.** The HP bars are flat, dark, angular panels like the classic native battle UI: player bottom-left, opponent top-right, with name, ♂/♀, Lv., HP bar, `hp/maxhp` and status chip. Doubles and FFA stack the extra panels above (player) or below (opponent). Trainer cards are a flat row with a trainer name chip and pokéball tiles. Hover a tile to see the Pokémon in it when revealed (animated sprite, name, level, types, HP bar and numbers, status, item) or an "Unrevealed Pokémon" card; hover a trainer name to see the trainer avatar in a popup.
- **Fight menu in the classic command-deck style.** Only the move menu is shown (plus its Battle / Switch tabs): a 2 × 2 grid of flat, angular, type-coloured move tiles with type and PP, the gimmick button of the format (Dynamax, Mega Evolution, Z-Moves, Terastallize, Ultra Burst) and the Switch list. The replay command deck, the "What will X do?" line and the Skip button are hidden; after a battle only the small Rematch bar shows. A new turn opens the move list right away.
- **Sword/Shield stadium arenas.** The arena is a real Pokémon Sword/Shield stadium screenshot again (Wyndon, Turffield, Hulbury, Motostoke, Ballonlea, Circhester, Hammerlocke, Standard), picked by the battle's Showdown backdrop group and scaled to cover the stage. The code-drawn stadium and the generator-made outdoor pictures are no longer used.
- **2D fallback in the new layout.** Pokémon without a 3D model (and all sprites with 3D off) keep their GIF sprite, placed on the near / far ground line in the near / far slot (doubles: side by side), shrunk to the 3D model size so big GIFs do not hide the field.

### Changed
- **One 3D field, one camera for the whole battle.** All Pokémon are drawn with a single shared camera (about 11.5° above the pitch, 2 m high), with its horizon on the horizon of the stadium picture. The player's Pokémon stands left of centre (x 218 of the 640-wide stage, about 5 m from the camera), the opponent right of centre (x 438, about 8.6 m away). They now face each other: the opponent turns its face toward the player's Pokémon, and the player's Pokémon turns its back to the camera with its head toward the opponent. Sizes follow from real height and distance (near 28 %, far 16.5 % of the stage height per metre, with the same min/max limits; wide Pokémon are scaled down to 62 %). The contact shadow is made from the model's own ground points (feet, paws, tail) laid on the pitch plane, so feet and shadow sit in the same perspective as the stadium.
- **Doubles and FFA on the same field.** Partners of each side stand side by side (132 layout px apart, about 1.3 m near and 2.2 m far), with the opponent team behind on the right; the camera fit for every move stays the same. Doubles and FFA models are drawn at 80 % scale, and the 2D GIF fallback uses the same slots.
- Native scripts and styles in the app page now carry a cache token that changes with each build.
- Version bumped to `2.0.0` in `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.lock` and `extension/manifest.json`.

### Fixed
- The enemy Pokémon now faces the player's Pokémon and the player's Pokémon turns toward the enemy (both were turned the wrong way and looked past each other).
- Pokémon look like they stand on the pitch: they share one camera and perspective with the stadium, and their shadows follow their feet.
- The battle stage re-scales on a window resize in fullscreen (Showdown's own breakpoint check would not see the change).
- Team tiles in fullscreen no longer show the old text tooltip; the native popup replaces it.
- Empty team slots are hidden and unrevealed slots show a clean pokéball tile.

## [1.9.0] - 2026-12-24

### Fixed
- **3D sprites are no longer cut off while they move.** Every Pokémon now gets a canvas with extra room on all sides (55% of its sprite box more, kept inside the battle stage), so moving parts stay inside the view: the idle sway, a mane, a tail, wings, attacks and hit reactions. Before, the canvas was only the 2D sprite box, so any movement past the box edge was cut off (for example Tauros's mane and tail).
- **The camera is fitted to the model's real perspective silhouette.** The viewer now projects points from every idle pose of the model and solves the camera distance, pitch and sideways offset, so the model's outline sits centred in its canvas and its lowest point rests on the arena floor line. Before, the fit used flat (orthographic) bounds, so a model with depth (a quadruped, or a model seen at an angle) sat off-centre and its near side was cut off.
- The contact shadow now sits under the points that touch the ground (paws, feet, tail tip) instead of the canvas centre.

### Changed
- The model keeps the size it has in the 2D sprite box; the bigger canvas is only for motion. Canvas resolution cap raised from 512 to 768 px so the bigger canvases stay sharp.
- Version bumped to `1.9.0` in `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.lock` and `extension/manifest.json`.

## [1.8.0] - 2026-12-24

### Fixed
- **3D sprites no longer sink into the ground.** Each model now stands upright on the ground line of the arena, and the camera sits above it and looks down at the field (about 17 degrees), like the arena camera does. Before, the model was leaned toward the viewer to fake the angle, which pushed a tail that points at the camera (Charizard's back sprite) below the ground line.
- The ground line now matches the model's ground point (feet and tail at the same height) instead of its silhouette centre, so nothing on a model is drawn below the ground line and the contact shadow sits under it.
- A model that stands low in its sprite box (a small opponent, or a far sprite with a tall box) is sized to the room above the ground line, so the top of the model is not cut off.

## [1.7.0] - 2026-12-24

### Added
- **Outdoor arenas, 14 arenas in total.** With 3D sprites on, each battle now picks its arena at random from the group that fits the battle's backdrop. Six new outdoor pictures join the eight stadiums: country route, lake shore, forest clearing, snowy mountain valley, desert canyon and crystal cave. Snow backdrops pick from the snow stadium and the snow valley, water backdrops from the water stadium, the lake and so on. Groups are in `ARENA_SETS` in `scripts/native-3d.js`; pictures and source notes: `vendor/arenas/README.md`.

### Changed
- **3D sprites stand on the ground.** The models are now seen a little from above, like the arena camera looks down at the field (they lean toward the viewer). The feet of each model are put exactly on the near or far ground line of the arena picture, and a soft contact shadow is drawn under each model. Before, the models were seen straight on and could look pasted onto the picture.
- Small opponents still reach the floor: a short sprite box is extended down to the ground line, and the model is placed with its feet there instead of in the middle of its sprite box.
- The model fit now includes the tilt (fill 94% of the sprite box, was 84%), so tilted models stay inside their view and keep their size.

## [1.6.0] - 2026-12-24

### Added
- **Game arenas in battles.** With 3D battle sprites on, battles now take place in a stadium arena from *Pokémon Sword and Shield* instead of the flat 2D backdrop. Eight arenas ship with the app (Wyndon, Turffield, Hulbury, Motostoke, Ballonlea, Circhester, Hammerlocke and the standard stadium). The battle's backdrop picks the arena: snow backdrops fight in the snow stadium, water backdrops in the water stadium, and so on. Weather and terrain text stays, without the 2D overlay picture. Arena pictures and source: `vendor/arenas/README.md`.
- **Reworked battle side banners.** The player and opponent cards are now dark glass panels with a "YOUR TEAM" / "OPPONENT" label, the trainer name, a framed trainer portrait with a team colour strip, and the six team slots in a 2 × 3 grid. Doubles and FFA cards use a compact layout.

### Changed
- 3D sprites stand on the arena floor: the player's Pokémon stands on the near side of the pitch and the opponent on the far side. A short sprite box (small Pokémon) is extended down to that line, so a small opponent no longer hovers above the floor.
- Enemy 3D sprites turn only a little toward the player's side (about 12 degrees) instead of about 26 degrees. Player back sprites keep the 150 degree turn.

### Fixed
- Tall 3D sprites (for example Iron Jugulis and Charizard back sprites) are no longer cut off behind the message bar. The model is sized from a union of 8 poses across the idle loop with 5% padding, filling 84% of the visible area, so moving wings and tails stay inside the view.

## [1.5.0] - 2026-12-24

### Added
- **3D battle sprites.** Battles show animated 3D models (Scarlet/Violet and Legends: Z-A, including the new Mega Evolutions) instead of the animated GIFs. The original sprite image stays in the battle scene, so positioning, switching and faint animations keep working; a canvas on top shows the model, turned 150 degrees for the back view (so part of the side still shows, like Showdown's back sprites) and playing the idle animation. 997 Showdown species and forms have a model (`manifest.json`); forms without their own model use the base species model, and anything not in the pack (Gigantamax forms, some older species) keeps the GIF. If a model fails to load, the GIF comes back.
- **Shiny 3D models.** Shiny sprites also use 3D models (`manifest-shiny.json`, 984 species and forms). Their colours come from the games' shiny models. The eight forms without a shiny model (Pikachu's caps and three Ogerpon masks) keep the shiny GIF.
- **Attack and hit animations.** Each model keeps four clips: the idle loop, a melee attack, a ranged attack and a hit reaction (renamed `idle`, `attack`, `special`, `hit`). The viewer hooks the battle scene so a Pokémon plays its melee attack for physical moves and its ranged attack for special moves when it uses a move, plays its hit reaction when it takes damage, and fades back to idle afterwards. The client's own lunge and effects still run on top.
- **Settings → Battle → 3D battle sprites** (on by default) turns the 3D sprites off and back on without a reload. New setting `threeDSprites` in `settings.json`; old settings files default it to on. Hidden in the browser extension.
- `vendor/pokemon3d/` ships the converted model pack: 992 normal and 984 shiny models from nostalgia64.com (Scarlet/Violet and Legends: Z-A), each reduced to idle, melee attack, ranged attack and hit clips with 320 px WebP base-colour textures (normal and occlusion maps dropped), non-posing animation channels removed, trimmed keyframes and Draco mesh compression (about 100–600 KB per model, about 500 MB in total). `vendor/three/` ships three.js r170 (MIT) with `GLTFLoader`, `DRACOLoader` and the Draco decoder. `scripts/prepare-dist.mjs` copies both to `/native/pokemon3d` and `/native/three` and adds the `three` import map.
- `scripts/native-3d.js`: the 3D sprite viewer (desktop app only).

### Fixed
- 3D battle sprites stay aligned with their GIF sprite when the battle stage is scaled to fit the window (smaller windows), and are sized to fill the sprite box (for example Lucario-Mega no longer looks tiny). Models are now measured in their battle idle pose instead of their bind pose and centred on their visible silhouette, so models with wide wings, long tails or a T-pose bind (for example Charizard) no longer look extremely small.
- Damage numbers and other battle result text now draw above the 3D model instead of going behind it for a moment (the model canvas no longer forces itself above the battle effects layer).
- Pokédex sprites for forms with hyphens (for example Rapidash-Galar and Gmax forms) now use Showdown's sprite id rule, so the right sprite loads; a form with no sprite of its own shows the base species sprite instead of a blank box.
- The model converter maps each material to its own base-colour and emissive texture (shiny models use their shiny textures) and keeps pose-holding bones as constant tracks, so models keep their real colours and clean poses (checked on shiny Charizard, Absol and other models across idle, attack, special and hit).

### Changed
- Version bumped to `1.5.0` in `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.lock` and `extension/manifest.json`.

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
