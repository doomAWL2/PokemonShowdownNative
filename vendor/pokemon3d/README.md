# 3D battle sprite pack

Converted 3D models for the **3D battle sprites** setting in the desktop app
(on by default; turn it off in Settings → Battle → *3D battle sprites*).
Pokémon without a model here keep their normal animated GIF sprite.

## Source

Models come from [nostalgia64.com](https://www.nostalgia64.com/assets):

- *Pokémon Scarlet/Violet* (CDN folder `pokemon-violet`) for most species and forms.
- *Pokémon Legends: Z-A* (`pokemon-legends-za`) for the Mega Evolutions (including
  the new Z-A Megas) and species not in Scarlet/Violet.

The site offers the model files free "for educational purposes" under fair use.
Pokémon and all models are © Nintendo / Creatures Inc. / GAME FREAK inc. This
project is a non-commercial fan client and is not affiliated with them.

## Conversion

Each model is reduced to one idle animation (`defaultwait01`) so a battle
sprite loads quickly:

1. The original GLB (10–37 MB, 100+ animation clips, PNG textures) is read.
2. Only the idle animation is kept; textures are resized to 512 px and encoded
   as WebP (quality 72).
3. The mesh is compressed with Draco (`KHR_draco_mesh_compression`).

Typical result: 150–400 KB per model (about 220 MB for the whole pack).

`manifest.json` maps a Showdown sprite id (`charizardmegax`, `pikachu`, …) to
the `.glb` file in this folder. It is generated from Showdown's
`data/pokedex.js`; forms with no model of their own fall back to the base
species model in the manifest, and anything not in the manifest uses the GIF.

## Third-party code

`vendor/three/` contains [three.js](https://threejs.org) r170 (MIT) —
`three.module.min.js`, `GLTFLoader`, `DRACOLoader`, `BufferGeometryUtils` and
the Draco decoder. It is copied to `/native/three/` by `scripts/prepare-dist.mjs`.
