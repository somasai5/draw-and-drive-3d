/**
 * terrain.js — Shared deterministic terrain height function for both 3D rendering and Rapier physics.
 */

export const TERRAIN_SIZE = 1800;
export const TERRAIN_SEGS = 72;
export const FLAT_BASIN_RADIUS = 260;

export function getTerrainHeightAt(x, z) {
  const dist = Math.hypot(x, z);
  if (dist <= FLAT_BASIN_RADIUS) return 0;
  const t = Math.min(1, (dist - FLAT_BASIN_RADIUS) / 480);
  const ridge =
    Math.sin(x * 0.012) * Math.cos(z * 0.012) * 28 +
    Math.sin((x + z) * 0.024) * 14 +
    Math.cos((x - z) * 0.04) * 6;
  return t * t * (55 + ridge);
}
