/**
 * drawCarCityPresets.js — Real-Estate City Procedural Atlases & Sandbox Blueprints
 *
 * Provides:
 * - Procedural high-craft glass skyscraper window atlas (color + emissive maps)
 * - Built-in starter city & stunt blueprints ("Downtown Jump", "Skyline Loop")
 * - LocalStorage Save/Load blueprint helpers
 */
import * as THREE from 'three';
import { safeGetItem, safeSetItem } from './storage.js';

const STORAGE_KEY = 'drawcar_sandbox_blueprint_v1';
const SAVE_SLOTS_KEY = 'drawcar_save_slots_v1';
const MAX_SAVE_SLOTS = 3;

export function createSkyscraperTextures() {
  const w = 512;
  const h = 1024;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const ctx = colCanvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const ectx = emCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d');

  // Dark architectural steel & tinted curtain-wall glass base
  ctx.fillStyle = '#09101d';
  ctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#202020'; // Glossy glass
  rctx.fillRect(0, 0, w, h);

  const cols = 10;
  const rows = 32;
  const cw = w / cols;
  const rh = h / rows;

  for (let r = 0; r < rows; r++) {
    // Structural floor spandrel band (matte steel)
    ctx.fillStyle = '#182438';
    ctx.fillRect(0, r * rh, w, 6);
    rctx.fillStyle = '#999999';
    rctx.fillRect(0, r * rh, w, 6);

    for (let c = 0; c < cols; c++) {
      const lit = Math.sin(r * 13.7 + c * 7.3) > -0.1;
      const warm = Math.cos(r * 5.1 + c * 11.9) > 0.2;
      const wx = c * cw + 6;
      const wy = r * rh + 8;
      const ww = cw - 12;
      const wh = rh - 12;

      if (lit) {
        const grad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        grad.addColorStop(0, warm ? '#fef3c7' : '#e0f2fe');
        grad.addColorStop(1, warm ? '#f59e0b' : '#38bdf8');
        ctx.fillStyle = grad;
        ctx.fillRect(wx, wy, ww, wh);
        ectx.fillStyle = warm ? '#fbbf24' : '#38bdf8';
        ectx.fillRect(wx, wy, ww, wh);
      } else {
        ctx.fillStyle = '#0f1b2e';
        ctx.fillRect(wx, wy, ww, wh);
      }
    }
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.anisotropy = 8;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, emissiveMap, roughnessMap };
}

export function createAsphaltTextures() {
  const size = 512;
  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const ctx = col.getContext('2d');

  ctx.fillStyle = '#1b2230';
  ctx.fillRect(0, 0, size, size);

  // Subtle aggregate tarmac grain
  for (let i = 0; i < 4500; i++) {
    const x = (Math.sin(i * 19.3) * 0.5 + 0.5) * size;
    const y = (Math.cos(i * 41.7) * 0.5 + 0.5) * size;
    const v = 22 + (i % 24);
    ctx.fillStyle = `rgb(${v},${v + 4},${v + 12})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle tire wear lanes
  ctx.fillStyle = 'rgba(10, 14, 22, 0.35)';
  ctx.fillRect(size * 0.22, 0, size * 0.14, size);
  ctx.fillRect(size * 0.64, 0, size * 0.14, size);

  const map = new THREE.CanvasTexture(col);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 2);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bctx = bump.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4500; i++) {
    const x = (Math.sin(i * 19.3) * 0.5 + 0.5) * size;
    const y = (Math.cos(i * 41.7) * 0.5 + 0.5) * size;
    const v = 90 + (i % 70);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(x, y, 2, 2);
  }
  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1, 2);

  return { map, bumpMap };
}

export function createConcreteTextures() {
  const size = 512;
  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const ctx = col.getContext('2d');

  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3200; i++) {
    const x = (Math.sin(i * 31.7) * 0.5 + 0.5) * size;
    const y = (Math.cos(i * 17.3) * 0.5 + 0.5) * size;
    const v = 132 + (i % 28);
    ctx.fillStyle = `rgb(${v},${v + 4},${v + 8})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Architectural poured concrete slab seams
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
  ctx.lineWidth = 2;
  const step = size / 4;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath(); ctx.moveTo(i * step, 0); ctx.lineTo(i * step, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * step); ctx.lineTo(size, i * step); ctx.stroke();
  }

  const map = new THREE.CanvasTexture(col);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  return { map };
}

export function createGateSignTexture(mainText = 'CHECKPOINT', accent = '#f59e0b') {
  const w = 1024;
  const h = 192;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, w, h);

  // Subtle LED dot matrix border & tech accents
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Left speedometer-style icon
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(96, 114, 42, Math.PI, 0);
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.beginPath();
  ctx.moveTo(96, 114);
  ctx.lineTo(122, 84);
  ctx.stroke();

  // Main glowing LED text
  ctx.font = '900 84px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.shadowColor = accent;
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(mainText, w * 0.5, h * 0.52);

  // Right chevrons >>
  ctx.fillStyle = accent;
  ctx.font = '900 72px system-ui, -apple-system, sans-serif';
  ctx.fillText('>>', w - 92, h * 0.52);

  const map = new THREE.CanvasTexture(c);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function createCheckerTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const step = size / 4;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#e2e8f0' : '#0f172a';
      ctx.fillRect(x * step, y * step, step, step);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function createRacingCurbTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const step = size / 4;
  for (let y = 0; y < 4; y++) {
    ctx.fillStyle = y % 2 === 0 ? '#dc2626' : '#f8fafc';
    ctx.fillRect(0, y * step, size, step);
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export const STARTER_BLUEPRINTS = {
  downtown: {
    name: 'Harbor Street Circuit',
    pieces: [
      // Sweeping closed S-curve harbor circuit matching the reference layout
      {
        type: 'road',
        width: 8.6,
        points: [
          { x: 0, y: 0.16, z: 24 },
          { x: 0, y: 0.16, z: -20 },
          { x: 0, y: 0.16, z: -64 },
          { x: -14, y: 0.16, z: -92 },
          { x: -46, y: 0.16, z: -96 },
          { x: -64, y: 0.16, z: -72 },
          { x: -50, y: 0.16, z: -42 },
          { x: -28, y: 0.16, z: -32 },
          { x: -34, y: 0.16, z: -6 },
          { x: -58, y: 0.16, z: 12 },
          { x: -52, y: 0.16, z: 38 },
          { x: -24, y: 0.16, z: 44 },
          { x: -4, y: 0.16, z: 36 },
          { x: 0, y: 0.16, z: 24 },
        ],
      },
      { type: 'startline', x: 0, y: 0, z: -4, yaw: 0 },
      { type: 'checkpoint', x: -56, y: 0, z: -60, yaw: -0.5 },
      { type: 'checkpoint', x: -38, y: 0, z: 41, yaw: Math.PI * 0.48 },
      { type: 'boost', x: 0, y: 0, z: -34, yaw: 0 },
      // Barriers lining the main straight
      { type: 'barrier', x: -5.4, y: 0, z: 4, yaw: Math.PI * 0.5 },
      { type: 'barrier', x: 5.4, y: 0, z: 4, yaw: Math.PI * 0.5 },
      { type: 'barrier', x: -5.4, y: 0, z: -12, yaw: Math.PI * 0.5 },
      { type: 'barrier', x: 5.4, y: 0, z: -12, yaw: Math.PI * 0.5 },
      // Stadium Grandstands along the main straight and outer corners
      { type: 'grandstand', x: 14, y: 0, z: -16, yaw: -Math.PI * 0.5 },
      { type: 'grandstand', x: 14, y: 0, z: -44, yaw: -Math.PI * 0.5 },
      { type: 'grandstand', x: -32, y: 0, z: -110, yaw: 0 },
      { type: 'grandstand', x: -76, y: 0, z: -68, yaw: Math.PI * 0.5 },
      // Waterfront Skyscraper Skyline across the harbor (dense city backdrop)
      { type: 'skyscraper', x: -10, y: 0, z: -158, yaw: 0, width: 14, depth: 14, height: 54 },
      { type: 'tower', x: -36, y: 0, z: -165, yaw: 0.2, width: 12, depth: 12, height: 68 },
      { type: 'skyscraper', x: 18, y: 0, z: -154, yaw: -0.1, width: 13, depth: 13, height: 46 },
      { type: 'skyscraper', x: -64, y: 0, z: -160, yaw: 0, width: 12, depth: 12, height: 50 },
      { type: 'skyscraper', x: 44, y: 0, z: -162, yaw: 0.15, width: 12, depth: 12, height: 40 },
      { type: 'tower', x: -90, y: 0, z: -150, yaw: 0, width: 11, depth: 11, height: 56 },
      { type: 'skyscraper', x: -116, y: 0, z: -158, yaw: 0.1, width: 14, depth: 14, height: 42 },
      { type: 'skyscraper', x: 70, y: 0, z: -156, yaw: -0.15, width: 13, depth: 13, height: 48 },
      { type: 'skyscraper', x: -22, y: 0, z: -188, yaw: 0, width: 15, depth: 15, height: 62 },
      { type: 'skyscraper', x: 8, y: 0, z: -186, yaw: 0.1, width: 14, depth: 14, height: 58 },
      { type: 'skyscraper', x: -52, y: 0, z: -186, yaw: -0.1, width: 14, depth: 14, height: 48 },
      { type: 'park', x: -16, y: 0, z: -62, yaw: 0 },
      { type: 'fountain', x: -16, y: 0, z: 10, yaw: 0 },
      // White paddock tents in the infield and pit pier
      { type: 'paddock', x: -16, y: 0, z: -22, yaw: 0 },
      { type: 'paddock', x: -28, y: 0, z: -72, yaw: 0.3 },
      { type: 'paddock', x: 22, y: 0, z: 6, yaw: Math.PI * 0.5 },
      { type: 'streetlight', x: 5.2, y: 0, z: -26, yaw: Math.PI },
      { type: 'streetlight', x: 5.2, y: 0, z: -50, yaw: Math.PI },
      { type: 'crate', x: -24, y: 0, z: 22, yaw: 0 },
      // Elevated highway overpass sweeping behind the harbor circuit
      {
        type: 'road',
        width: 9.2,
        points: [
          { x: -120, y: 7.5, z: 60 },
          { x: -115, y: 7.5, z: -20 },
          { x: -108, y: 7.5, z: -95 },
          { x: -65, y: 7.5, z: -128 },
          { x: 25, y: 7.5, z: -132 },
        ],
      },
    ],
  },
  skyline: {
    name: 'Skyline Loop',
    pieces: [
      { type: 'road', width: 6, points: [{ x: 0, y: 0.16, z: 10 }, { x: 0, y: 0.16, z: -26 }] },
      { type: 'boost', x: 0, z: -16, yaw: 0 },
      { type: 'loop', x: 0, z: -38, yaw: 0, radius: 9.5, width: 6 },
      { type: 'ramp', x: 0, z: -62, yaw: 0, width: 6, length: 10, height: 3.5 },
      { type: 'ring', x: 0, y: 6.2, z: -74, yaw: 0 },
      { type: 'tower', x: -18, z: -38, yaw: 0, width: 10, depth: 10, height: 44 },
      { type: 'skyscraper', x: 18, z: -38, yaw: 0, width: 11, depth: 11, height: 36 },
      { type: 'skyscraper', x: -16, z: -66, yaw: 0.2, width: 9, depth: 9, height: 30 },
      { type: 'plaza', x: 18, z: -64, yaw: 0 },
    ],
  },
  stuntpark: {
    name: 'Sky Stunt Park',
    pieces: [
      { type: 'road', width: 9.2, points: [{ x: 0, y: 0.16, z: 24 }, { x: 0, y: 0.16, z: -120 }] },
      { type: 'startline', x: 0, y: 0, z: -4, yaw: 0 },
      { type: 'boost', x: 0, y: 0, z: -22, yaw: 0 },
      { type: 'loop', x: 0, y: 0, z: -48, yaw: 0, radius: 10.5, width: 7 },
      { type: 'boost', x: 0, y: 0, z: -72, yaw: 0 },
      { type: 'ramp', x: 0, y: 0, z: -92, yaw: 0, width: 7.5, length: 12, height: 4.2 },
      { type: 'ring', x: 0, y: 7.2, z: -108, yaw: 0 },
      { type: 'ring', x: 0, y: 8.5, z: -124, yaw: 0 },
      { type: 'crate', x: -12, y: 0, z: -30, yaw: 0.2 },
      { type: 'crate', x: 12, y: 0, z: -30, yaw: -0.2 },
      { type: 'crate', x: 0, y: 0, z: -140, yaw: 0 },
      { type: 'grandstand', x: -18, y: 0, z: -55, yaw: Math.PI * 0.5 },
      { type: 'grandstand', x: 18, y: 0, z: -55, yaw: -Math.PI * 0.5 },
      { type: 'paddock', x: 20, y: 0, z: -10, yaw: 0 },
      { type: 'tower', x: -28, y: 0, z: -95, yaw: 0.2, width: 12, depth: 12, height: 52 },
      { type: 'skyscraper', x: 28, y: 0, z: -95, yaw: -0.2, width: 13, depth: 13, height: 46 },
    ],
  },
  figure8: {
    name: 'Figure-8 Overpass',
    pieces: [
      {
        type: 'road',
        width: 8.0,
        points: [
          { x: 0, y: 0.16, z: 22 },
          { x: 0, y: 0.16, z: -40 },
          { x: 26, y: 0.16, z: -72 },
          { x: 52, y: 0.16, z: -48 },
          { x: 40, y: 0.16, z: -12 },
          { x: -38, y: 0.16, z: -12 },
          { x: -52, y: 0.16, z: -48 },
          { x: -26, y: 0.16, z: -72 },
          { x: 0, y: 0.16, z: -40 },
          { x: 0, y: 0.16, z: 22 },
        ],
      },
      { type: 'startline', x: 0, y: 0, z: -4, yaw: 0 },
      { type: 'checkpoint', x: 48, y: 0, z: -30, yaw: 0.2 },
      { type: 'checkpoint', x: -48, y: 0, z: -30, yaw: -0.2 },
      { type: 'boost', x: 0, y: 0, z: -22, yaw: 0 },
      { type: 'tunnel', x: 0, y: 0, z: -12, yaw: Math.PI * 0.5 },
      { type: 'bridge', x: 0, y: 6.5, z: -12, yaw: 0, height: 6.5 },
      { type: 'grandstand', x: 16, y: 0, z: 8, yaw: -Math.PI * 0.5 },
      { type: 'park', x: 24, y: 0, z: -44, yaw: 0 },
      { type: 'fountain', x: -24, y: 0, z: -44, yaw: 0 },
      { type: 'skyscraper', x: -72, y: 0, z: -60, yaw: 0.1, width: 14, depth: 14, height: 48 },
      { type: 'tower', x: 72, y: 0, z: -60, yaw: -0.1, width: 12, depth: 12, height: 58 },
    ],
  },
  overdrive: {
    name: 'Overdrive City Grid',
    pieces: buildOverdriveCityPieces(),
  },
};

function buildOverdriveCityPieces() {
  const pieces = [];
  // Sweeping curved outer Ring Boulevard matching the Grand City Ring
  const ringPts = [];
  const ringSegs = 28;
  for (let i = 0; i <= ringSegs; i++) {
    const a = (i / ringSegs) * Math.PI * 2;
    const rx = Math.cos(a) * 145;
    const rz = Math.sin(a) * 108;
    ringPts.push({
      x: Number(rx.toFixed(1)),
      y: 0.16,
      z: Number((rz < -78 ? -78 : rz).toFixed(1)),
    });
  }
  pieces.push({ type: 'road', width: 9.4, points: ringPts });

  // Central North-South Grand Avenue & East-West Cross Boulevards
  pieces.push({ type: 'road', width: 9.2, points: [{ x: 0, y: 0.16, z: 108 }, { x: 0, y: 0.16, z: -78 }] });
  pieces.push({ type: 'road', width: 8.8, points: [{ x: -140, y: 0.16, z: 54 }, { x: 140, y: 0.16, z: 54 }] });
  pieces.push({ type: 'road', width: 8.8, points: [{ x: -135, y: 0.16, z: -48 }, { x: 135, y: 0.16, z: -48 }] });
  pieces.push({ type: 'road', width: 8.8, points: [{ x: 64, y: 0.16, z: 102 }, { x: 64, y: 0.16, z: -78 }] });

  // Startline, checkpoints & boost avenues
  pieces.push({ type: 'startline', x: 0, y: 0, z: 24, yaw: 0 });
  pieces.push({ type: 'boost', x: 0, y: 0, z: -16, yaw: 0 });
  pieces.push({ type: 'checkpoint', x: 64, y: 0, z: 0, yaw: 0 });
  pieces.push({ type: 'checkpoint', x: -120, y: 0, z: 0, yaw: Math.PI });
  pieces.push({ type: 'boost', x: 0, y: 0, z: -78, yaw: Math.PI * 0.5 });

  // Downtown Skyscrapers framing the Obelisk Plaza (center-right)
  for (const [bx, bz, kind, h] of [
    [16, -34, 'skyscraper', 56],
    [46, -34, 'tower', 64],
    [46, 18, 'skyscraper', 48],
    [16, 22, 'plaza', 0],
    [44, -6, 'park', 0],
    [14, -6, 'park', 0],
  ]) {
    pieces.push({
      type: kind,
      x: bx,
      y: 0,
      z: bz,
      yaw: 0,
      ...(h ? { width: 13, depth: 13, height: h } : {}),
    });
  }

  // West & South-West curved avenue blocks (mid-rise residential/commercial + parks)
  for (const [bx, bz, kind, h] of [
    [-26, -24, 'skyscraper', 38],
    [-52, -18, 'tower', 46],
    [-28, 18, 'fountain', 0],
    [-58, 22, 'park', 0],
    [-92, -18, 'skyscraper', 34],
    [-96, 18, 'skyscraper', 32],
    [-92, -72, 'tower', 42],
    [-48, -72, 'skyscraper', 40],
    [-46, 82, 'skyscraper', 28],
    [-92, 78, 'park', 0],
    [22, 82, 'grandstand', 0],
  ]) {
    pieces.push({
      type: kind,
      x: bx,
      y: 0,
      z: bz,
      yaw: 0,
      ...(h ? { width: 13, depth: 13, height: h } : {}),
    });
  }

  // Boulevard streetlights
  for (const sz of [-32, 0, 32]) {
    pieces.push({ type: 'streetlight', x: 6.0, y: 0, z: sz, yaw: Math.PI });
    pieces.push({ type: 'streetlight', x: -6.0, y: 0, z: sz, yaw: 0 });
  }
  return pieces;
}

export function saveBlueprintToStorage(constructs) {
  try {
    const clean = constructs.map(({ id, vx, vy, vz, hit, ...rest }) => rest);
    return safeSetItem(STORAGE_KEY, JSON.stringify({ version: 1, savedAt: Date.now(), pieces: clean }));
  } catch {
    return false;
  }
}

export function loadBlueprintFromStorage() {
  try {
    const raw = safeGetItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.pieces)) return parsed.pieces;
    return null;
  } catch {
    return null;
  }
}

function readRawSlots() {
  try {
    const raw = safeGetItem(SAVE_SLOTS_KEY);
    if (!raw) return [null, null, null];
    const parsed = JSON.parse(raw);
    const slots = [null, null, null];
    if (Array.isArray(parsed)) {
      for (let i = 0; i < MAX_SAVE_SLOTS; i++) {
        const entry = parsed[i];
        if (entry && typeof entry === 'object' && Array.isArray(entry.pieces)) {
          slots[i] = {
            version: Number(entry.version) || 1,
            name: String(entry.name || `Slot ${i + 1}`).slice(0, 32),
            savedAt: Number(entry.savedAt) || 0,
            pieces: entry.pieces,
          };
        }
      }
    }
    return slots;
  } catch {
    return [null, null, null];
  }
}

export function listSaveSlots() {
  return readRawSlots().map((entry, idx) => (entry
    ? { slot: idx, name: entry.name, pieceCount: entry.pieces.length, savedAt: entry.savedAt }
    : { slot: idx, name: `Empty Slot ${idx + 1}`, pieceCount: 0, savedAt: 0 }));
}

export function saveSlotToStorage(slotIndex, name, constructs) {
  if (slotIndex < 0 || slotIndex >= MAX_SAVE_SLOTS) return false;
  const slots = readRawSlots();
  const clean = (constructs || []).map(({ id, vx, vy, vz, hit, ...rest }) => rest);
  slots[slotIndex] = {
    version: 1,
    name: String(name || `Track ${slotIndex + 1}`).trim().slice(0, 32) || `Track ${slotIndex + 1}`,
    savedAt: Date.now(),
    pieces: clean,
  };
  return safeSetItem(SAVE_SLOTS_KEY, JSON.stringify(slots));
}

export function loadSlotFromStorage(slotIndex) {
  if (slotIndex < 0 || slotIndex >= MAX_SAVE_SLOTS) return null;
  return readRawSlots()[slotIndex] || null;
}

export function deleteSaveSlot(slotIndex) {
  if (slotIndex < 0 || slotIndex >= MAX_SAVE_SLOTS) return false;
  const slots = readRawSlots();
  slots[slotIndex] = null;
  return safeSetItem(SAVE_SLOTS_KEY, JSON.stringify(slots));
}
