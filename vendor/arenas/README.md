# Battle arena backgrounds

These pictures are the battle arenas drawn behind the 3D sprites (desktop app
only, v1.6.0–v1.9.0 and again since v2.0.0). Each battle picks one stadium at
random from the group that fits the battle's normal Showdown backdrop (snow,
water, forest, cave, desert, dark, city, meadow), so snow backdrops fight in
Circhester and water backdrops in Hulbury.

Only the eight Sword/Shield stadium screenshots are used since v2.0.0:

| File | Place |
| --- | --- |
| `wyndon.jpg` | Wyndon Stadium (meadow, city) |
| `turffield.jpg` | Turffield Stadium (forest, meadow) |
| `hulbury.jpg` | Hulbury Stadium (water) |
| `motostoke.jpg` | Motostoke Stadium (desert, meadow) |
| `ballonlea.jpg` | Ballonlea Stadium (dark) |
| `circhester.jpg` | Circhester Stadium (snow) |
| `hammerlocke.jpg` | Hammerlocke Stadium (cave) |
| `standard.jpg` | Standard stadium (city, meadow) |

`ARENA_SETS` in `scripts/native-3d.js` holds the groups.

The six outdoor pictures (`route`, `lake`, `woods`, `snowfield`, `canyon`,
`cave`) were image-generator paintings and are **not used** since v2.0.0.
They stay in this folder for history only and are not copied into the app.

## Source

The eight stadium pictures start from the Sword/Shield battle background
screenshots on <https://www.serebii.net/swordshield/battlebackgrounds.shtml>.
The creatures, the trainer and the UI buttons were edited out of each
screenshot.

All files are 1392 × 752 JPEG images (about 120–380 KB each, about 2.7 MB in
total). `scripts/prepare-dist.mjs` copies the eight stadium pictures to
`/native/arenas/`.

Pokémon and Pokémon Sword/Shield are trademarks of Nintendo, Creatures and
Game Freak. The stadium pictures are used for non-commercial fan display
only.
