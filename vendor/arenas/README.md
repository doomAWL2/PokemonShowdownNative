# Battle arena backgrounds

**Not used since v2.0.0.** The arena is now drawn in code by `scripts/native-3d.js`
(stadium stands, LED board and pitch in the colours of the battle's backdrop
group), and these pictures are no longer copied into the app. The notes below
are kept for history.

These fourteen pictures were the battle arenas used behind the 3D sprites in
battles (desktop app only, v1.6.0–v1.9.0). Each battle picks its arena at random from the
group that fits the battle's normal Showdown backdrop (snow, water, forest,
cave, desert, dark, city, meadow), so snow backdrops fight in the snow arenas
and water backdrops in the water ones.

| File | Place |
| --- | --- |
| `wyndon.jpg` | Wyndon Stadium (meadow) |
| `turffield.jpg` | Turffield Stadium (forest, city) |
| `hulbury.jpg` | Hulbury Stadium (water) |
| `motostoke.jpg` | Motostoke Stadium (desert) |
| `ballonlea.jpg` | Ballonlea Stadium (dark) |
| `circhester.jpg` | Circhester Stadium (snow) |
| `hammerlocke.jpg` | Hammerlocke Stadium (cave) |
| `standard.jpg` | Standard stadium (city) |
| `route.jpg` | Country route with a dirt path (meadow, forest, dark) |
| `lake.jpg` | Lake shore (water, meadow) |
| `woods.jpg` | Forest clearing (forest) |
| `snowfield.jpg` | Snowy mountain valley (snow) |
| `canyon.jpg` | Desert canyon (desert) |
| `cave.jpg` | Crystal cave (cave) |

`ARENA_SETS` in `scripts/native-3d.js` holds the groups.

## Source

The eight stadium pictures start from the Sword/Shield battle background
screenshots on <https://www.serebii.net/swordshield/battlebackgrounds.shtml>.
The creatures, the trainer and the UI buttons were edited out of each
screenshot.

The six outdoor pictures (`route`, `lake`, `woods`, `snowfield`, `canyon`,
`cave`) are new paintings made for this app with an image generator, in the
style of the Sword/Shield battle backgrounds (empty field, no people or
creatures).

All files are 1392 × 752 JPEG images (about 120–380 KB each, about 2.7 MB in
total). `scripts/prepare-dist.mjs` copies this folder to `/native/arenas/`.

Pokémon and Pokémon Sword/Shield are trademarks of Nintendo, Creatures and
Game Freak. The stadium pictures are used for non-commercial fan display
only.
