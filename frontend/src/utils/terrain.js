/**
 * terrain.js — Shared deterministic fBm + ridged-noise terrain heightmap for
 * both Three.js rendering and Rapier3D physics.
 */

export const TERRAIN_SIZE = 1800;
export const TERRAIN_SEGS = 96;
export const FLAT_BASIN_RADIUS = 260;

function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x, z, octaves = 4) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(x * freq, z * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return val;
}

function ridgedNoise(x, z, octaves = 3) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise(x * freq, z * freq) * 2 - 1);
    val += amp * n * n;
    freq *= 2.1;
    amp *= 0.5;
  }
  return val;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

const MAX_SCULPT_STAMPS = 64;
const sculptStamps = [];

export function addTerrainSculpt(x, z, delta = 2.5, radius = 20) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const stamp = {
    x: Math.max(-900, Math.min(900, Number(x))),
    z: Math.max(-900, Math.min(900, Number(z))),
    delta: Math.max(-12, Math.min(12, Number(delta) || 0)),
    radius: Math.max(6, Math.min(60, Number(radius) || 20)),
  };
  sculptStamps.push(stamp);
  if (sculptStamps.length > MAX_SCULPT_STAMPS) sculptStamps.shift();
  return stamp;
}

export function clearTerrainSculpts() {
  sculptStamps.length = 0;
}

export function getTerrainSculpts() {
  return sculptStamps.map((s) => ({ ...s }));
}

export function getTerrainHeightAt(x, z) {
  // Keep harbor bay & Skyline Island basin flat so mountains never poke through water or island plaza
  const inHarborCorridor = z < -118 && z > -460 && x > -135 && x < 95;
  const dist = Math.hypot(x, z);
  let base = 0;
  if (!inHarborCorridor && dist > FLAT_BASIN_RADIUS) {
    const blend = smoothstep(FLAT_BASIN_RADIUS, FLAT_BASIN_RADIUS + 260, dist);
    const hills = fbm(x * 0.0032 + 11.4, z * 0.0032 - 7.1, 4) * 34;
    const ridges = ridgedNoise(x * 0.0022 - 3.7, z * 0.0022 + 5.2, 3) * 78;
    base = blend * (hills + ridges * smoothstep(FLAT_BASIN_RADIUS + 60, FLAT_BASIN_RADIUS + 420, dist));
  }
  for (let i = 0; i < sculptStamps.length; i++) {
    const s = sculptStamps[i];
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < s.radius) {
      const t = 1 - d / s.radius;
      base += s.delta * (t * t * (3 - 2 * t));
    }
  }
  return Math.max(-8, base);
}
