# 3D battle sprite pack

Converted 3D models for the **3D battle sprites** setting in the desktop app
(on by default; turn it off in Settings → Battle → *3D battle sprites*).
Pokémon without a model here keep their normal animated GIF sprite.

## Source

Models come from [nostalgia64.com](https://www.nostalgia64.com/assets) (shiny models use the `-shiny` / `shiny-` files of the same CDs):

- *Pokémon Scarlet/Violet* (CDN folder `pokemon-violet`) for most species and forms.
- *Pokémon Legends: Z-A* (`pokemon-legends-za`) for the Mega Evolutions (including
  the new Z-A Megas) and species not in Scarlet/Violet.

The site offers the model files free "for educational purposes" under fair use.
Pokémon and all models are © Nintendo / Creatures Inc. / GAME FREAK inc. This
project is a non-commercial fan client and is not affiliated with them.

## Conversion

Each model is reduced to four short animation clips so a battle sprite loads
quickly and still moves in battle:

1. The original GLB (10–37 MB, 70–100+ animation clips, PNG textures) is read.
2. Only four clips are kept and renamed to roles: `idle` (`defaultwait01`
   from Z-A, `Idle` from Scarlet/Violet), `attack` (melee attack:
   `attack01`/`Lunging Melee Attack`), `special` (ranged attack:
   `rangeattack01`/`Ranged Attack (Start)`) and `hit` (`damage01`/
   `Short Hit Reaction`). Animation channels that do not move are removed when
   their value equals the node's rest transform; constant channels that hold a
   different pose (the battle stance of skeletons that are stored in a T-pose)
   are kept as two-key tracks so every clip poses the model correctly.
3. Textures are reduced to the base-colour and emissive maps (normal and
   occlusion maps are dropped), resized to 320 px and encoded as WebP
   (quality 62). Node, material and image names are stripped.
4. Attack keyframes are halved (special and hit keep every third key, idle
   every second key, last key kept) to cut clip size.
5. The mesh is compressed with Draco (`KHR_draco_mesh_compression`).

Typical result: 100–600 KB per model (about 500 MB for the 992 normal and 984
shiny models).

`manifest.json` maps a Showdown sprite id (`charizardmegax`, `pikachu`, …) to
the normal `.glb` file in this folder. `manifest-shiny.json` maps the same ids
to their shiny model (`<id>-shiny.glb`). Both are generated from Showdown's
`data/pokedex.js`; forms with no model of their own fall back to the base
species model in the manifest, forms without a shiny model (Pikachu's cap
forms and three Ogerpon masks) keep the shiny GIF, and anything not in the
manifest uses the GIF.

## Third-party code

`vendor/three/` contains [three.js](https://threejs.org) r170 (MIT) —
`three.module.min.js`, `GLTFLoader`, `DRACOLoader`, `BufferGeometryUtils` and
the Draco decoder. It is copied to `/native/three/` by `scripts/prepare-dist.mjs`.
