# Asset Inventory & Licensing Notes

## 3D Models & Textures (`frontend/public/`)

- **`frontend/public/env/sky_1k.hdr`** — HDR environment map (Poly Haven style `sky_1k.hdr`, verify CC0 source before public redistribution).
- **`frontend/public/models/Barrel_01/`** — `model.gltf`, `Barrel_01.bin`, and PBR textures (`Barrel_01_explosive_arm/diff/nor`) (Poly Haven style CC0 asset — confirm provenance before commercial release).
- **`frontend/public/models/concrete_road_barrier/`** — `model.gltf`, `.bin`, and PBR textures (Poly Haven style CC0 asset — confirm provenance before commercial release).
- **`frontend/public/textures/`** — `asphalt_*`, `concrete_*`, `grass_*`, `wood_*` (`_diff`, `_nor`, `_rough` JPG maps).
- **`frontend/public/art/drawcar_hero.jpg`** — Hero banner artwork.

## Audio & Procedural Assets

- All in-game sound effects and synthwave BGM in `frontend/src/utils/audio.js` are synthesized procedurally via the browser Web Audio API (no external audio files).
- City skyscrapers, road surfaces, water shaders, terrain, trees, vehicles, and UI icons are procedurally generated in code.
