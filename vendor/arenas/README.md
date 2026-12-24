# Battle arena backgrounds

These eight pictures are the battle arenas drawn behind the Pokémon by
`scripts/native-arenas.js` (v1.5.0). Each battle picks one stadium from the
group that fits the battle's normal Showdown backdrop (snow, water, forest,
cave, desert, dark, city, meadow), so snow backdrops fight in Circhester and
water backdrops in Hulbury.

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

`ARENA_SETS` in `scripts/native-arenas.js` holds the groups.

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
