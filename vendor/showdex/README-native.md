# Showdex (embedded in Pokémon Showdown! Native)

This folder holds the unmodified output of the **standalone** build of
[Showdex](https://github.com/doshidak/showdex) **v1.4.2**, built with the
changes below. Showdex is open source under **AGPL-3.0** (see `LICENSE`).

- Upstream source: https://github.com/doshidak/showdex/tree/v1.4.2
- Upstream license: AGPL-3.0
- Build command: `BUILD_TARGET=standalone pnpm build:standalone:fast` (output of
  `dist/standalone/` copied here)
- License of this app: AGPL-3.0 (root `LICENSE`)

## Changes from upstream v1.4.2

The full diff is in `showdex-native.patch`. It has three small changes:

1. `src/pages/Hellodex/HellodexPreactBootstrapper.ts` and
   `src/pages/Hellodex/HellodexClassicBootstrapper.ts`: the Hellodex page is
   only opened at start when `window.__PSN_SHOWDEX_AUTOOPEN__` is not `false`.
   The app sets that flag from **Settings → Showdex → Open Showdex at start**
   (off by default), so Showdex opens only from the Showdex tab or Alt+S.
   Without the flag, Showdex opens as upstream does.
2. `.env`: `TELEDEX_ENABLED=false`, so Showdex's telemetry (Teledex) and the
   Devdex panel are off in this app.

## How the app loads it

`scripts/native-ui.js` adds `/showdex/main.js` after the Showdown client is
ready (desktop app only, **Settings → Showdex → Showdex** must be on).
`scripts/prepare-dist.mjs` copies this folder to
`play.pokemonshowdown.com/showdex/` and adds the Showdex fonts (Work Sans,
Fira Code) to the app page.
