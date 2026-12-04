/**
 * drawCarModes.js — Infinite Space City & Stunt Sandbox Physics Engine
 *
 * Supports:
 * - Freehand-drawn 3D roads, launch ramps, elevated bridges, boost strips, 360° stunt loops
 * - Real-estate city buildings (skyscrapers, stepped towers, plazas) with solid wall collision
 * - Interactive stunt jump rings & physics-driven smashable crate stacks
 * - Live stunt score, airtime combos, and blueprint loading
 */

import { DRIVE_CONFIG, SIM_CONFIG } from '../config/gameConfig.js';
import { getTerrainHeightAt } from './terrain.js';

export const ASPHALT_BOOSTS = [];

let nextPieceId = 1;

export function createAsphaltState(playerProfile, playerPaint) {
  return {
    mode: 'asphalt',
    player: {
      carProfile: playerProfile,
      paintId: playerPaint,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      suspPitch: 0,
      grounded: true,
      speed: 0,
      nitro: 100,
      maxNitro: 100,
      boosting: false,
      _lastSurfacePitch: 0,
      _wasOnRamp: false,
      _loopProgress: 0,
      _activeLoopId: null,
    },
    constructs: [],
    boostPads: ASPHALT_BOOSTS,
    distance: 0,
    topSpeed: 0,
    stuntScore: 0,
    airtime: 0,
    lastStuntLabel: '',
    time: 0,
    driftAccum: 0,
    race: {
      active: false,
      lapStartTime: 0,
      lastLapMs: 0,
      bestLapMs: 0,
      passedIds: [],
      currentSamples: [],
      bestSamples: [],
      sampleTimer: 0,
    },
    collectibles: createCollectibles(),
    collectedCount: 0,
    starSetsCompleted: 0,
  };
}

export function createCollectibles() {
  const coords = [
    [0, 1.5, -28], [26, 1.5, 0], [-28, 1.5, 18], [48, 1.5, -42],
    [-52, 1.5, -36], [68, 1.5, 32], [-66, 1.5, 58], [18, 1.5, 76],
    [110, 1.5, -18], [-105, 1.5, -12], [135, 1.5, 55], [0, 1.5, -110],
  ];
  return coords.map(([x, y, z], i) => ({ id: i + 1, x, y, z, collected: false }));
}

export function stepCollectibles(state) {
  if (!state?.collectibles || !state?.player) return 0;
  const p = state.player;
  let newlyCollected = 0;
  for (const star of state.collectibles) {
    if (star.collected) continue;
    const dx = (p.x || 0) - star.x;
    const dy = (p.y || 0) + 0.8 - star.y;
    const dz = (p.z || 0) - star.z;
    if (dx * dx + dy * dy + dz * dz < 3.8 * 3.8) {
      star.collected = true;
      newlyCollected += 1;
      state.collectedCount = (state.collectedCount || 0) + 1;
      p.stuntScore = (p.stuntScore || 0) + 250;
      p.nitro = Math.min(100, (p.nitro || 0) + 35);
      state.stuntScore = (state.stuntScore || 0) + 250;
      state.lastStuntLabel = '⭐ STUNT STAR +250';
      state.lastStuntTimer = 2.0;
    }
  }
  if (newlyCollected > 0 && state.collectibles.every((c) => c.collected)) {
    state.starSetsCompleted = (state.starSetsCompleted || 0) + 1;
    p.stuntScore = (p.stuntScore || 0) + 1000;
    state.stuntScore = (state.stuntScore || 0) + 1000;
    state.lastStuntLabel = '🌟 ALL 12 STARS! +1000';
    state.lastStuntTimer = 3.0;
    for (const c of state.collectibles) c.collected = false;
  }
  return newlyCollected;
}

export function snapCoord(val, grid = 4) {
  return Math.round(val / grid) * grid;
}

export function addConstructPiece(state, piece) {
  const assignedId = piece.id != null ? piece.id : nextPieceId++;
  if (typeof assignedId === 'number' && assignedId >= nextPieceId) {
    nextPieceId = assignedId + 1;
  }
  const item = { ...piece, id: assignedId };
  if (item.type === 'crate' || item.type === 'cone' || item.type === 'hydrant') {
    item.hit = false;
    item.vx = 0;
    item.vy = 0;
    item.vz = 0;
  }
  if (item.type === 'ring') {
    item.cooldown = 0;
  }
  state.constructs.push(item);
  return item;
}

export function getPieceFootprint(piece) {
  const type = piece.type;
  const base = piece.y || 0;
  if (type === 'skyscraper' || type === 'helipad') {
    return { hw: (piece.width || (type === 'helipad' ? 14 : 10)) * 0.5, hd: (piece.depth || (type === 'helipad' ? 14 : 10)) * 0.5, h: piece.height || (type === 'helipad' ? 38 : 34), base };
  }
  if (type === 'garage') return { hw: (piece.width || 16) * 0.5, hd: (piece.depth || 18) * 0.5, h: piece.height || 5.2, base };
  if (type === 'evstation') return { hw: 5.2, hd: 6.0, h: 4.8, base };
  if (type === 'house') return { hw: (piece.width || 9) * 0.5, hd: (piece.depth || 9) * 0.5, h: 7.2, base };
  if (type === 'billboard') return { hw: 4.2, hd: 1.0, h: 6.0, base };
  if (type === 'tower') {
    return { hw: (piece.width || 9) * 0.5, hd: (piece.depth || 9) * 0.5, h: piece.height || 40, base };
  }
  if (type === 'plaza') return { hw: 7, hd: 7, h: 0.4, base };
  if (type === 'park') return { hw: 8, hd: 8, h: 4.5, base };
  if (type === 'fountain') return { hw: 6.2, hd: 6.2, h: 2.8, base };
  if (type === 'ramp' || type === 'megaramp') {
    const isMega = type === 'megaramp';
    return { hw: (piece.width || (isMega ? 9.0 : 5.5)) * 0.5, hd: (piece.length || (isMega ? 16 : 10)) * 0.5, h: piece.height || (isMega ? 6.2 : 3.4), base };
  }
  if (type === 'bridge') return { hw: (piece.width || 5.5) * 0.5, hd: (piece.length || 14) * 0.5, h: piece.height || 3.2, base };
  if (type === 'tunnel') return { hw: 4.0, hd: 9.0, h: 6.1, base };
  if (type === 'loop') return { hw: 3.5, hd: 9.5, h: 19, base };
  if (type === 'boost') return { hw: 2.6, hd: 4.2, h: 0.3, base };
  if (type === 'jumppad') return { hw: 3.0, hd: 3.0, h: 0.5, base };
  if (type === 'sweeper') return { hw: 4.8, hd: 4.8, h: 2.4, base };
  if (type === 'barrier') return { hw: 2.2, hd: 0.6, h: 1.0, base };
  if (type === 'crate') return { hw: 1.5, hd: 1.5, h: 2.2, base };
  if (type === 'cone') return { hw: 1.2, hd: 1.2, h: 0.9, base };
  if (type === 'hydrant') return { hw: 0.6, hd: 0.6, h: 1.3, base };
  if (type === 'glassgate') return { hw: 4.0, hd: 0.6, h: 5.5, base };
  if (type === 'streetlight') return { hw: 0.7, hd: 0.7, h: 7.5, base };
  if (type === 'ring') return { hw: 4.0, hd: 1.2, h: 8.0, base };
  if (type === 'startline' || type === 'checkpoint') return { hw: 4.5, hd: 1.0, h: 6.5, base };
  if (type === 'grandstand') return { hw: 10, hd: 4.5, h: 8.5, base };
  if (type === 'paddock') return { hw: 6, hd: 4, h: 4.2, base };
  return { hw: 2.5, hd: 2.5, h: 2.0, base };
}

export function validatePiecePlacement(constructs, piece, { allowStack = false } = {}) {
  if (!piece || piece.type === 'road') return { valid: true, reason: '' };
  const fp = getPieceFootprint(piece);
  const rA = Math.hypot(fp.hw, fp.hd) * 0.78;
  const topA = fp.base + fp.h;

  for (const c of constructs) {
    if (c.type === 'road' || c.id === piece.id) continue;
    if (typeof c.x !== 'number' || typeof c.z !== 'number') continue;
    const fpB = getPieceFootprint(c);
    const rB = Math.hypot(fpB.hw, fpB.hd) * 0.78;
    const dist = Math.hypot((piece.x || 0) - c.x, (piece.z || 0) - c.z);
    if (dist < (rA + rB) * 0.82) {
      const topB = fpB.base + fpB.h;
      const verticalOverlap = fp.base < topB - 0.25 && topA > fpB.base + 0.25;
      if (verticalOverlap) {
        return { valid: false, reason: `Overlaps ${c.type}` };
      }
      if (!allowStack && fp.base > 0.25 && Math.abs(fp.base - topB) < 0.6) {
        return { valid: false, reason: `Enable Stack to place on ${c.type}` };
      }
    }
  }
  return { valid: true, reason: '' };
}

export function respawnCar(state) {
  const r = state.player;
  let spawnX = 0;
  let spawnY = 0;
  let spawnZ = 8;
  let bestDist = Infinity;

  for (const c of state.constructs) {
    if (c.type === 'road' && Array.isArray(c.points) && c.points.length > 0) {
      const pt = c.points[0];
      const d = Math.hypot(pt.x - r.x, pt.z - r.z);
      if (d < bestDist) {
        bestDist = d;
        spawnX = pt.x;
        spawnY = (pt.y || 0.16) + 0.2;
        spawnZ = pt.z;
      }
    }
  }

  r.x = spawnX;
  r.y = spawnY;
  r.z = spawnZ;
  r.vx = 0;
  r.vy = 0;
  r.vz = 0;
  r.speed = 0;
  r.pitch = 0;
  r.grounded = true;
  r._activeLoopId = null;
  r._loopProgress = 0;
  r.nitro = Math.max(r.nitro, 50);
}

export function resolveCarCollision(state, opponent) {
  if (!opponent || typeof opponent.x !== 'number' || typeof opponent.z !== 'number') return false;
  const r = state.player;
  const dy = Math.abs((r.y || 0) - (opponent.y || 0));
  if (dy > 2.6) return false;

  const dx = r.x - opponent.x;
  const dz = r.z - opponent.z;
  const dist = Math.hypot(dx, dz);
  const minDist = DRIVE_CONFIG.carCollisionRadius * 2;
  if (dist >= minDist || dist < 0.001) return false;

  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = minDist - dist;
  r.x += nx * overlap * 0.55;
  r.z += nz * overlap * 0.55;

  const relVx = r.vx - (opponent.vx || 0);
  const relVz = r.vz - (opponent.vz || 0);
  const vn = relVx * nx + relVz * nz;
  if (vn < 0) {
    const impulse = -(1 + DRIVE_CONFIG.carCollisionRestitution) * vn * 0.65;
    const capped = Math.min(18, Math.max(2, impulse));
    r.vx += nx * capped;
    r.vz += nz * capped;
    return true;
  }
  return false;
}

export function undoConstructPiece(state) {
  return state.constructs.pop() || null;
}

export function findConstructNear(constructs, x, z, maxDist = 10) {
  let best = null;
  let bestD = maxDist;
  for (let i = (constructs || []).length - 1; i >= 0; i--) {
    const c = constructs[i];
    if (c.type === 'road') continue;
    if (typeof c.x !== 'number' || typeof c.z !== 'number') continue;
    const d = Math.hypot(c.x - x, c.z - z);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

export function removeConstructNear(state, x, z, maxDist = 7) {
  let bestIdx = -1;
  let bestD = maxDist;
  for (let i = state.constructs.length - 1; i >= 0; i--) {
    const c = state.constructs[i];
    let d = Infinity;
    if (c.type === 'road' && Array.isArray(c.points)) {
      for (const pt of c.points) {
        d = Math.min(d, Math.hypot(pt.x - x, pt.z - z));
      }
    } else if (typeof c.x === 'number' && typeof c.z === 'number') {
      d = Math.hypot(c.x - x, c.z - z);
    }
    if (d < bestD) {
      bestD = d;
      bestIdx = i;
    }
  }
  if (bestIdx >= 0) {
    return state.constructs.splice(bestIdx, 1)[0];
  }
  return null;
}

export function clearConstructs(state) {
  state.constructs.length = 0;
}

export function loadBlueprint(state, pieces = []) {
  clearConstructs(state);
  if (Array.isArray(pieces)) {
    for (const p of pieces) {
      if (!p || typeof p !== 'object' || typeof p.type !== 'string') continue;
      addConstructPiece(state, p);
    }
  }
  // Reset player to origin facing -Z
  const r = state.player;
  r.x = 0;
  r.y = 0;
  r.z = 8;
  r.vx = 0;
  r.vy = 0;
  r.vz = 0;
  r.yaw = 0;
  r.pitch = 0;
  r.grounded = true;
  r._activeLoopId = null;
  r._loopProgress = 0;
}

function toLocal(x, z, cx, cz, yaw = 0) {
  const dx = x - cx;
  const dz = z - cz;
  const cos = Math.cos(-yaw);
  const sin = Math.sin(-yaw);
  return { lx: dx * cos - dz * sin, lz: dx * sin + dz * cos };
}

/**
 * Return the top stacking surface height at (x, z) so new pieces can stack on existing ones.
 */
export function getStackHeightAt(constructs, x, z) {
  let topY = 0;
  for (const c of constructs) {
    const base = c.y || 0;
    if (c.type === 'skyscraper' || c.type === 'tower' || c.type === 'helipad') {
      const { lx, lz } = toLocal(x, z, c.x, c.z, c.yaw);
      const hw = (c.width || (c.type === 'tower' ? 9 : 10)) * 0.5;
      const hd = (c.depth || (c.type === 'tower' ? 9 : 10)) * 0.5;
      if (Math.abs(lx) <= hw && Math.abs(lz) <= hd) {
        topY = Math.max(topY, base + (c.height || (c.type === 'tower' ? 40 : 34)));
      }
    } else if (c.type === 'bridge') {
      const { lx, lz } = toLocal(x, z, c.x, c.z, c.yaw);
      if (Math.abs(lx) <= (c.width || 5.5) * 0.5 && Math.abs(lz) <= (c.length || 14) * 0.5) {
        topY = Math.max(topY, base + (c.height || 3.2));
      }
    } else if (c.type === 'plaza' || c.type === 'park') {
      const { lx, lz } = toLocal(x, z, c.x, c.z, c.yaw);
      const half = c.type === 'park' ? 8 : 7;
      if (Math.abs(lx) <= half && Math.abs(lz) <= half) {
        topY = Math.max(topY, base + 0.36);
      }
    } else if (c.type === 'tunnel') {
      const { lx, lz } = toLocal(x, z, c.x, c.z, c.yaw);
      if (Math.abs(lx) <= 3.7 && Math.abs(lz) <= 9) {
        topY = Math.max(topY, base + 6.05);
      }
    } else if (c.type === 'fountain') {
      if (Math.hypot(x - c.x, z - c.z) <= 6.2) {
        topY = Math.max(topY, base + 0.55);
      }
    } else if (c.type === 'barrier') {
      const { lx, lz } = toLocal(x, z, c.x, c.z, c.yaw);
      if (Math.abs(lx) <= 2.2 && Math.abs(lz) <= 0.6) {
        topY = Math.max(topY, base + 1.0);
      }
    } else if (c.type === 'crate' && !c.hit) {
      if (Math.hypot(x - c.x, z - c.z) <= 1.6) {
        topY = Math.max(topY, base + 2.2);
      }
    } else if (c.type === 'road' && Array.isArray(c.points) && c.points.length >= 2) {
      const halfW = (c.width || 5.6) * 0.5;
      for (let i = 0; i < c.points.length - 1; i++) {
        const a = c.points[i];
        const b = c.points[i + 1];
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const len2 = abx * abx + abz * abz;
        if (len2 < 0.01) continue;
        const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / len2));
        const dist = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t));
        if (dist <= halfW) {
          topY = Math.max(topY, (a.y || 0.16) + ((b.y || 0.16) - (a.y || 0.16)) * t + 0.15);
        }
      }
    }
  }
  return topY;
}

/**
 * Sample the highest drivable surface (y, pitch, isRamp) under world (x, z).
 */
export function sampleSurfaceAt(constructs, x, z, currentY = 0) {
  let bestY = getTerrainHeightAt(x, z);
  let bestPitch = 0;
  let onRamp = false;

  for (const c of constructs) {
    const base = c.y || 0;
    if (c.type === 'ramp' || c.type === 'megaramp') {
      const { lx, lz } = toLocal(x, z, c.x, c.z, c.yaw);
      const halfW = (c.width || 5.5) * 0.5;
      const halfL = (c.length || 10) * 0.5;
      if (Math.abs(lx) <= halfW && lz >= -halfL && lz <= halfL) {
        const t = (halfL - lz) / (c.length || 10);
        const sy = base + Math.max(0, Math.min(1, t)) * (c.height || 3.4);
        if (sy <= currentY + 1.5 && sy >= bestY) {
          bestY = sy;
          bestPitch = Math.atan2(c.height || 3.4, c.length || 10);
          onRamp = true;
        }
      }
    } else if (c.type === 'bridge') {
      const { lx, lz } = toLocal(x, z, c.x, c.z, c.yaw);
      const halfW = (c.width || 5.5) * 0.5;
      const halfL = (c.length || 14) * 0.5;
      const sy = base + (c.height || 3.2);
      if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfL && sy <= currentY + 1.3 && sy >= bestY) {
        bestY = sy;
        bestPitch = 0;
        onRamp = false;
      }
    } else if (c.type === 'plaza' || c.type === 'park') {
      const { lx, lz } = toLocal(x, z, c.x, c.z, c.yaw);
      const half = c.type === 'park' ? 8 : 7;
      const sy = base + 0.28;
      if (Math.abs(lx) <= half && Math.abs(lz) <= half && sy <= currentY + 1.0 && sy >= bestY) {
        bestY = sy;
        bestPitch = 0;
        onRamp = false;
      }
    } else if (c.type === 'tunnel') {
      const { lx, lz } = toLocal(x, z, c.x, c.z, c.yaw);
      if (Math.abs(lx) <= 3.7 && Math.abs(lz) <= 9) {
        const roofY = base + 6.05;
        const floorY = base + 0.25;
        if (currentY > base + 5.0 && roofY >= bestY) {
          bestY = roofY;
          bestPitch = 0;
          onRamp = false;
        } else if (floorY <= currentY + 1.0 && floorY >= bestY) {
          bestY = floorY;
          bestPitch = 0;
          onRamp = false;
        }
      }
    } else if (c.type === 'garage') {
      const { lx, lz } = toLocal(x, z, c.x, c.z, c.yaw);
      const hw = (c.width || 16) * 0.5;
      const hd = (c.depth || 18) * 0.5;
      const deckH = c.height || 5.2;
      if (Math.abs(lx) <= hw && Math.abs(lz) <= hd) {
        const deckY = base + deckH;
        if (lz <= hd * 0.3 && deckY <= currentY + 1.5 && deckY >= bestY) {
          bestY = deckY;
          bestPitch = 0;
          onRamp = false;
        } else if (lx <= 0 && lz > hd * 0.3) {
          const t = Math.max(0, Math.min(1, (hd - lz) / (hd * 0.7)));
          const rampY = base + t * deckH;
          if (rampY <= currentY + 1.5 && rampY >= bestY) {
            bestY = rampY;
            bestPitch = Math.atan2(deckH, hd * 0.7);
            onRamp = true;
          }
        } else if (base + 0.3 <= currentY + 1.0 && base + 0.3 >= bestY) {
          bestY = base + 0.3;
          bestPitch = 0;
          onRamp = false;
        }
      }
    } else if (c.type === 'skyscraper' || c.type === 'tower' || c.type === 'helipad') {
      const { lx, lz } = toLocal(x, z, c.x, c.z, c.yaw);
      const hw = (c.width || (c.type === 'helipad' ? 14 : c.type === 'tower' ? 9 : 10)) * 0.5;
      const hd = (c.depth || (c.type === 'helipad' ? 14 : c.type === 'tower' ? 9 : 10)) * 0.5;
      const roofY = base + (c.height || (c.type === 'helipad' ? 2.5 : c.type === 'tower' ? 40 : 34));
      if (Math.abs(lx) <= hw && Math.abs(lz) <= hd && roofY <= currentY + 1.5 && roofY >= bestY) {
        bestY = roofY;
        bestPitch = 0;
        onRamp = false;
      }
    } else if (c.type === 'road' && Array.isArray(c.points) && c.points.length >= 2) {
      const halfW = (c.width || 5.4) * 0.5;
      for (let i = 0; i < c.points.length - 1; i++) {
        const a = c.points[i];
        const b = c.points[i + 1];
        const abx = b.x - a.x;
        const abz = b.z - a.z;
        const len2 = abx * abx + abz * abz;
        if (len2 < 0.01) continue;
        const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / len2));
        const px = a.x + abx * t;
        const pz = a.z + abz * t;
        const dist = Math.hypot(x - px, z - pz);
        if (dist <= halfW) {
          const sy = (a.y || 0.16) + ((b.y || 0.16) - (a.y || 0.16)) * t;
          if (sy <= currentY + 1.4 && sy >= bestY) {
            bestY = sy;
            bestPitch = Math.atan2((b.y || 0.16) - (a.y || 0.16), Math.sqrt(len2));
            onRamp = false;
          }
        }
      }
    }
  }

  // Static Drivable Harbor Suspension Bridge (x = -20, z = -118..-342) & Skyline Island (z = -440..-340)
  if (Math.abs(x - (-20)) <= 7.0 && z <= -118 && z >= -342) {
    let by = 14.0;
    let bpitch = 0;
    if (z > -158) {
      const t = (-118 - z) / 40;
      by = 0.25 + t * 13.75;
      bpitch = Math.atan2(13.75, 40);
    } else if (z < -302) {
      const t = (z - (-342)) / 40;
      by = 0.25 + t * 13.75;
      bpitch = -Math.atan2(13.75, 40);
    }
    if (by <= currentY + 1.5 && by >= bestY) {
      bestY = by;
      bestPitch = bpitch;
      onRamp = bpitch !== 0;
    }
  } else if (x >= -110 && x <= 70 && z <= -340 && z >= -440) {
    if (0.35 <= currentY + 1.5 && 0.35 >= bestY) {
      bestY = 0.35;
      bestPitch = 0;
      onRamp = false;
    }
  }

  return { y: bestY, pitch: bestPitch, onRamp };
}

export function stepAsphaltWorld(state, input, dt = 1 / 60) {
  const safeDt = Math.min(0.033, Math.max(0.001, dt));
  const events = [];
  state.time += safeDt;

  const r = state.player;
  const throttle = typeof input.moveY === 'number' && Math.abs(input.moveY) > 0.05
    ? input.moveY
    : (input.forward ? 1 : 0) - (input.backward ? 0.65 : 0);
  const steer = typeof input.moveX === 'number' && Math.abs(input.moveX) > 0.05
    ? -input.moveX
    : (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const boost = Boolean(input.boost) && r.nitro > 4;
  const handbrake = Boolean(input.handbrake);

  r.boosting = boost;
  if (boost) r.nitro = Math.max(0, r.nitro - DRIVE_CONFIG.nitroDrainPerSec * safeDt);
  else r.nitro = Math.min(r.maxNitro, r.nitro + DRIVE_CONFIG.nitroRegenPerSec * safeDt);

  // Active 360° Stunt Loop Traversal
  if (r._activeLoopId !== null) {
    const loopPiece = state.constructs.find((c) => c.id === r._activeLoopId);
    if (loopPiece) {
      const rad = loopPiece.radius || 9.5;
      const spd = Math.max(18, r.speed);
      r._loopProgress += (spd / rad) * safeDt;
      if (r._loopProgress >= Math.PI * 2) {
        r._activeLoopId = null;
        r._loopProgress = 0;
        r.y = 0.1;
        r.pitch = 0;
        r.grounded = true;
        state.stuntScore += 400;
        state.lastStuntLabel = '360° LOOP +400';
        events.push({ type: 'loop_complete' });
      } else {
        const theta = r._loopProgress;
        const fwdX = -Math.sin(loopPiece.yaw || 0);
        const fwdZ = -Math.cos(loopPiece.yaw || 0);
        const sideX = Math.cos(loopPiece.yaw || 0);
        const sideZ = -Math.sin(loopPiece.yaw || 0);
        const offset = (theta / (Math.PI * 2) - 0.5) * 4.2;
        const forwardPos = Math.sin(theta) * rad;
        r.x = loopPiece.x + fwdX * forwardPos + sideX * offset;
        r.z = loopPiece.z + fwdZ * forwardPos + sideZ * offset;
        r.y = rad * (1 - Math.cos(theta));
        r.yaw = loopPiece.yaw || 0;
        r.pitch = theta;
        r.vx = fwdX * spd;
        r.vz = fwdZ * spd;
        r.speed = spd;
        state.distance += r.speed * safeDt;
        return { events };
      }
    } else {
      r._activeLoopId = null;
    }
  }

  const massFactor = Math.max(0.75, Math.min(1.35, 1100 / (r.carProfile?.stats?.massKg || 1100)));
  const maxSpd = (DRIVE_CONFIG.baseTopSpeed + (r.carProfile?.stats?.topSpeed || 60) * DRIVE_CONFIG.profileSpeedScale) * (boost ? DRIVE_CONFIG.boostSpeedMult : 1.0);
  const accel = DRIVE_CONFIG.baseAccel * massFactor * (boost ? DRIVE_CONFIG.boostAccelMult : 1.0);
  const fwdX = -Math.sin(r.yaw);
  const fwdZ = -Math.cos(r.yaw);

  if (r.grounded && (Math.abs(throttle) > 0.05 || boost)) {
    const drive = boost && Math.abs(throttle) < 0.05 ? 1 : throttle;
    r.vx += fwdX * drive * accel * safeDt;
    r.vz += fwdZ * drive * accel * safeDt;
  }

  const spd = Math.hypot(r.vx, r.vz);
  const speedRatio = Math.min(1, spd / Math.max(1, maxSpd));
  const steerSpeedScale = 1 - speedRatio * (1 - DRIVE_CONFIG.steerHighSpeedFactor);
  const steerAuthority = r.grounded ? 1.0 : 0.35;
  r.yaw += steer * Math.min(1, spd / 3.5) * DRIVE_CONFIG.steerBaseRate * steerSpeedScale * steerAuthority * safeDt;

  if (r.grounded) {
    const dot = r.vx * fwdX + r.vz * fwdZ;
    const onPaved = r._onPaved !== false;
    const weatherMult = state.weather === 'rain' ? 0.65 : 1.0;
    const surfaceMult = onPaved ? 1.0 : 0.72;
    const gripRate = (handbrake ? DRIVE_CONFIG.handbrakeGrip : DRIVE_CONFIG.normalGrip) * weatherMult * surfaceMult;
    const gripAlpha = 1 - Math.exp(-gripRate * 60 * safeDt);
    r.vx = r.vx * (1 - gripAlpha) + fwdX * dot * gripAlpha;
    r.vz = r.vz * (1 - gripAlpha) + fwdZ * dot * gripAlpha;

    const grassDrag = onPaved ? 0 : 0.45;
    const dragRate = (Math.abs(throttle) < 0.05 && !boost ? DRIVE_CONFIG.coastDragRate : DRIVE_CONFIG.throttleDragRate) + grassDrag;
    const dragFactor = Math.exp(-dragRate * safeDt);
    r.vx *= dragFactor;
    r.vz *= dragFactor;
  }

  const clamped = Math.hypot(r.vx, r.vz);
  if (clamped > maxSpd) {
    r.vx = (r.vx / clamped) * maxSpd;
    r.vz = (r.vz / clamped) * maxSpd;
  }
  const prevSpeed = r.speed;
  r.speed = Math.hypot(r.vx, r.vz);
  const longAccel = (r.speed - prevSpeed) / safeDt;
  const targetSuspPitch = r.grounded ? Math.max(-0.08, Math.min(0.08, -longAccel * 0.0022)) : 0;
  r.suspPitch = (r.suspPitch || 0) + (targetSuspPitch - (r.suspPitch || 0)) * (1 - Math.exp(-10 * safeDt));
  r.x += r.vx * safeDt;
  r.z += r.vz * safeDt;

  // Solid Collisions (Prevent driving below/inside buildings, ramp backs, tunnel walls, fountains & barriers)
  for (const c of state.constructs) {
    const base = c.y || 0;
    if (c.type === 'skyscraper' || c.type === 'tower' || c.type === 'helipad' || c.type === 'house') {
      const { lx, lz } = toLocal(r.x, r.z, c.x, c.z, c.yaw);
      const defW = c.type === 'tower' ? 9 : c.type === 'house' ? 9 : 10;
      const defH = c.type === 'tower' ? 40 : c.type === 'house' ? 4.4 : 34;
      const halfW = (c.width || defW) * 0.5 + 1.3;
      const halfD = (c.depth || defW) * 0.5 + 1.3;
      const top = base + (c.height || defH);
      if (Math.abs(lx) < halfW && Math.abs(lz) < halfD && r.y >= base - 0.5 && r.y < top - 0.6) {
        const ox = halfW - Math.abs(lx);
        const oz = halfD - Math.abs(lz);
        const pushX = ox < oz ? (lx > 0 ? ox : -ox) : 0;
        const pushZ = ox < oz ? 0 : (lz > 0 ? oz : -oz);
        const cos = Math.cos(c.yaw || 0);
        const sin = Math.sin(c.yaw || 0);
        r.x += pushX * cos - pushZ * sin;
        r.z += pushX * sin + pushZ * cos;
        r.vx *= -0.4;
        r.vz *= -0.4;
      }
    } else if (c.type === 'ramp' || c.type === 'megaramp') {
      const { lx, lz } = toLocal(r.x, r.z, c.x, c.z, c.yaw);
      const halfW = (c.width || 5.5) * 0.5 + 0.9;
      const halfL = (c.length || 10) * 0.5 + 0.9;
      if (Math.abs(lx) < halfW && Math.abs(lz) < halfL) {
        const t = Math.max(0, Math.min(1, (halfL - lz) / (c.length || 10)));
        const rampY = base + t * (c.height || 3.4);
        if (r.y + 1.2 < rampY) {
          // Car tried to enter under/from the tall back or side of the ramp!
          const ox = halfW - Math.abs(lx);
          const oz = Math.abs(lz - -halfL);
          const pushX = ox < oz ? (lx > 0 ? ox : -ox) : 0;
          const pushZ = ox < oz ? 0 : -oz;
          const cos = Math.cos(c.yaw || 0);
          const sin = Math.sin(c.yaw || 0);
          r.x += pushX * cos - pushZ * sin;
          r.z += pushX * sin + pushZ * cos;
          r.vx *= -0.35;
          r.vz *= -0.35;
        }
      }
    } else if (c.type === 'tunnel') {
      const { lx, lz } = toLocal(r.x, r.z, c.x, c.z, c.yaw);
      if (Math.abs(lz) < 9.5 && r.y >= base - 0.5 && r.y < base + 5.2) {
        // Left & Right solid tunnel walls (inner clear width +/- 3.0)
        if (Math.abs(lx) > 2.4 && Math.abs(lx) < 4.8) {
          const pushX = lx > 0 ? (2.4 - lx) : (-2.4 - lx);
          const cos = Math.cos(c.yaw || 0);
          const sin = Math.sin(c.yaw || 0);
          r.x += pushX * cos;
          r.z += pushX * sin;
          r.vx *= 0.6;
          r.vz *= 0.6;
        }
      }
    } else if (c.type === 'fountain') {
      const dist = Math.hypot(r.x - c.x, r.z - c.z);
      if (dist < 7.2 && dist > 0.01 && r.y >= base - 0.5 && r.y < base + 3.2) {
        const push = (7.2 - dist) / dist;
        r.x += (r.x - c.x) * push;
        r.z += (r.z - c.z) * push;
        r.vx *= -0.4;
        r.vz *= -0.4;
      }
    } else if (c.type === 'barrier') {
      const { lx, lz } = toLocal(r.x, r.z, c.x, c.z, c.yaw);
      if (Math.abs(lx) < 2.9 && Math.abs(lz) < 1.3 && r.y >= base - 0.5 && r.y < base + 1.2) {
        const ox = 2.9 - Math.abs(lx);
        const oz = 1.3 - Math.abs(lz);
        const pushX = ox < oz ? (lx > 0 ? ox : -ox) : 0;
        const pushZ = ox < oz ? 0 : (lz > 0 ? oz : -oz);
        const cos = Math.cos(c.yaw || 0);
        const sin = Math.sin(c.yaw || 0);
        r.x += pushX * cos - pushZ * sin;
        r.z += pushX * sin + pushZ * cos;
        r.vx *= -0.45;
        r.vz *= -0.45;
      }
    } else if (c.type === 'streetlight') {
      const dist = Math.hypot(r.x - c.x, r.z - c.z);
      if (dist < 1.2 && dist > 0.01 && r.y >= base - 0.5 && r.y < base + 7.5) {
        const push = (1.2 - dist) / dist;
        r.x += (r.x - c.x) * push;
        r.z += (r.z - c.z) * push;
        r.vx *= -0.4;
        r.vz *= -0.4;
      }
    }
  }

  // 3D Vertical & Constructed Surface Physics
  const surf = sampleSurfaceAt(state.constructs, r.x, r.z, r.y);
  if (r._wasOnRamp && !surf.onRamp && r.grounded && r.speed > 5) {
    r.vy = Math.max(r.vy, r.speed * Math.sin(r._lastSurfacePitch) * 1.08);
    r.grounded = false;
    events.push({ type: 'ramp_launch' });
  }

  if (!r.grounded || r.y > surf.y + 0.08) {
    r.vy -= DRIVE_CONFIG.gravity * safeDt;
    state.airtime += safeDt;
  }

  const nextY = r.y + r.vy * safeDt;
  const groundPitchAlpha = 1 - Math.exp(-22 * safeDt);
  const airPitchAlpha = 1 - Math.exp(-10 * safeDt);
  if (nextY <= surf.y + 0.02) {
    if (!r.grounded && r.vy < -5) {
      const pts = Math.round(state.airtime * 120);
      if (pts >= 60) {
        state.stuntScore += pts;
        state.lastStuntLabel = `BIG AIR +${pts}`;
      }
      events.push({ type: 'land' });
    }
    state.airtime = 0;
    r.y = surf.y;
    r.vy = 0;
    r.grounded = true;
    r.pitch += (surf.pitch - r.pitch) * groundPitchAlpha;
  } else {
    r.y = nextY;
    r.grounded = false;
    const airPitch = Math.max(-0.55, Math.min(0.55, r.vy / Math.max(12, r.speed)));
    r.pitch += (airPitch - r.pitch) * airPitchAlpha;
  }

  // Kill-plane & out-of-bounds safety
  if (r.y < SIM_CONFIG.killPlaneY || Math.abs(r.x) > SIM_CONFIG.worldBounds || Math.abs(r.z) > SIM_CONFIG.worldBounds) {
    respawnCar(state);
    events.push({ type: 'respawn' });
  }

  r._wasOnRamp = surf.onRamp;
  r._lastSurfacePitch = surf.pitch;
  r._onPaved = surf.y > 0.05 || surf.onRamp;

  state.distance += r.speed * safeDt;
  state.topSpeed = Math.max(state.topSpeed, Math.round(r.speed * 4.5));

  // Interactive Stunt Loops, Boost Strips, Jump Rings & Smashable Crates
  for (const c of state.constructs) {
    if (c.type === 'boost' && Math.hypot(r.x - c.x, r.z - c.z) < 3.8 && Math.abs(r.y - (c.y || 0)) < 1.5) {
      r.nitro = r.maxNitro;
      r.vx += fwdX * 9;
      r.vz += fwdZ * 9;
      events.push({ type: 'boost_pad' });
    } else if (c.type === 'evstation') {
      if ((c.cooldown || 0) > 0) c.cooldown -= safeDt;
      if (Math.hypot(r.x - c.x, r.z - c.z) < 5.5 && Math.abs(r.y - (c.y || 0)) < 3.0) {
        r.nitro = Math.min(r.maxNitro || 100, r.nitro + 45 * safeDt);
        state.lastStuntLabel = '⚡ EV NITRO RECHARGE';
        if ((c.cooldown || 0) <= 0) {
          c.cooldown = 1.2;
          events.push({ type: 'boost_pad' });
        }
      }
    } else if (c.type === 'billboard' && !c.hit) {
      if (r.speed > 7 && Math.hypot(r.x - c.x, r.z - c.z) < 4.5 && Math.abs(r.y - (c.y || 0)) < 5.0) {
        c.hit = true;
        state.stuntScore += 150;
        state.lastStuntLabel = '💥 BILLBOARD SMASH +150';
        events.push({ type: 'smash_bonus' });
      }
    } else if (c.type === 'jumppad') {
      if ((c.cooldown || 0) > 0) c.cooldown -= safeDt;
      else if (Math.hypot(r.x - c.x, r.z - c.z) < 3.4 && Math.abs(r.y - (c.y || 0)) < 1.8) {
        c.cooldown = 0.65;
        r.vy = 18.5;
        r.grounded = false;
        r.nitro = Math.min(r.maxNitro || 100, r.nitro + 25);
        state.stuntScore += 250;
        state.lastStuntLabel = 'JUMP PAD +250';
        events.push({ type: 'ramp_launch' });
      }
    } else if (c.type === 'sweeper') {
      if ((c.cooldown || 0) > 0) c.cooldown -= safeDt;
      else if (Math.hypot(r.x - c.x, r.z - c.z) < 4.8 && Math.abs(r.y - (c.y || 0)) < 2.2) {
        c.cooldown = 0.7;
        const dx = r.x - c.x || 1;
        const dz = r.z - c.z || 1;
        const d = Math.hypot(dx, dz) || 1;
        r.vx = (dx / d) * 14;
        r.vz = (dz / d) * 14;
        r.vy = 6.5;
        r.grounded = false;
        state.lastStuntLabel = 'SWEEPER HIT!';
        events.push({ type: 'smash_bonus' });
      }
    } else if (c.type === 'loop' && r.grounded && r.speed > 13 && Math.hypot(r.x - c.x, r.z - c.z) < 4.5) {
      r._activeLoopId = c.id;
      r._loopProgress = 0.05;
      events.push({ type: 'loop_enter' });
    } else if (c.type === 'ring') {
      if (c.cooldown > 0) c.cooldown -= safeDt;
      else if (Math.hypot(r.x - c.x, r.z - c.z) < 4.2 && Math.abs(r.y - (c.y || 5.5)) < 3.6) {
        c.cooldown = 2.0;
        r.nitro = r.maxNitro;
        state.stuntScore += 500;
        state.lastStuntLabel = 'SKY RING +500';
        events.push({ type: 'ring_bonus' });
      }
    } else if (c.type === 'glassgate' && !c.hit) {
      if (r.speed > 7 && Math.hypot(r.x - c.x, r.z - c.z) < 4.0 && Math.abs(r.y - (c.y || 0)) < 4.5) {
        c.hit = true;
        state.stuntScore += 200;
        state.lastStuntLabel = '💎 GLASS SHATTER +200';
        events.push({ type: 'smash_bonus' });
      }
    } else if (c.type === 'crate' || c.type === 'cone' || c.type === 'hydrant') {
      const hitDist = c.type === 'crate' ? 3.0 : 2.4;
      if (!c.hit && Math.hypot(r.x - c.x, r.z - c.z) < hitDist && Math.abs(r.y - (c.y || 0)) < 2.2) {
        c.hit = true;
        const sideJitter = ((c.id || 1) % 5 - 2) * 1.1;
        c.vx = r.vx * 1.25 + sideJitter;
        c.vy = 9 + Math.min(12, r.speed * 0.45);
        c.vz = r.vz * 1.25 - sideJitter;
        const pts = c.type === 'crate' ? 150 : c.type === 'hydrant' ? 100 : 75;
        state.stuntScore += pts;
        state.lastStuntLabel = c.type === 'hydrant' ? '💦 HYDRANT +100' : c.type === 'cone' ? '🚧 CONES +75' : 'SMASH +150';
        events.push({ type: 'smash_bonus' });
      } else if (c.hit && (c.y > 0 || c.vy > 0)) {
        c.x += c.vx * safeDt;
        c.z += c.vz * safeDt;
        c.vy -= 24 * safeDt;
        c.y = Math.max(0, (c.y || 0) + c.vy * safeDt);
        if (c.y <= 0) {
          const slideDamp = Math.exp(-9 * safeDt);
          c.vx *= slideDamp;
          c.vz *= slideDamp;
          c.vy = 0;
        }
      }
    }
  }

  // Drift combo scoring
  if (r.grounded && r.speed > 13 && Math.abs(steer) > 0.5 && (handbrake || Math.abs(r.suspPitch || 0) > 0.01)) {
    state.driftAccum = (state.driftAccum || 0) + safeDt;
    if (state.driftAccum >= 0.65) {
      state.driftAccum = 0;
      state.stuntScore += 75;
      state.lastStuntLabel = 'DRIFT +75';
    }
  } else {
    state.driftAccum = 0;
  }

  // Race gates: Start/Finish & Checkpoints + Best-Lap Ghost recording
  const rc = state.race;
  if (rc) {
    if (rc.active) {
      rc.sampleTimer += safeDt;
      if (rc.sampleTimer >= 0.1) {
        rc.sampleTimer = 0;
        rc.currentSamples.push({
          t: (state.time - rc.lapStartTime) * 1000,
          x: r.x,
          y: r.y,
          z: r.z,
          yaw: r.yaw,
        });
      }
    }
    const checkpoints = state.constructs.filter((c) => c.type === 'checkpoint');
    for (const c of state.constructs) {
      if (c.type === 'checkpoint' && Math.hypot(r.x - c.x, r.z - c.z) < 5.5 && Math.abs(r.y - (c.y || 0)) < 4.5) {
        if (rc.active && !rc.passedIds.includes(c.id)) {
          rc.passedIds.push(c.id);
          state.lastStuntLabel = `CHECKPOINT ${rc.passedIds.length}/${checkpoints.length}`;
          events.push({ type: 'checkpoint' });
        }
      } else if (c.type === 'startline' && Math.hypot(r.x - c.x, r.z - c.z) < 5.5 && Math.abs(r.y - (c.y || 0)) < 4.5) {
        const elapsed = (state.time - rc.lapStartTime) * 1000;
        if (!rc.active) {
          rc.active = true;
          rc.lapStartTime = state.time;
          rc.passedIds = [];
          rc.currentSamples = [];
          rc.sampleTimer = 0;
          state.lastStuntLabel = 'RACE STARTED!';
          events.push({ type: 'lap_start' });
        } else if (elapsed > 2500 && rc.passedIds.length >= checkpoints.length) {
          rc.lastLapMs = Math.round(elapsed);
          const isBest = rc.bestLapMs === 0 || rc.lastLapMs < rc.bestLapMs;
          if (isBest) {
            rc.bestLapMs = rc.lastLapMs;
            rc.bestSamples = rc.currentSamples.slice();
          }
          rc.lapStartTime = state.time;
          rc.passedIds = [];
          rc.currentSamples = [];
          rc.sampleTimer = 0;
          state.stuntScore += 500;
          state.lastStuntLabel = isBest
            ? `NEW BEST ${(rc.bestLapMs / 1000).toFixed(2)}s!`
            : `LAP ${(rc.lastLapMs / 1000).toFixed(2)}s`;
          events.push({ type: 'lap_complete' });
        }
      }
    }
  }

  return { events };
}

export function stepInteractiveObjects(state, safeDt) {
  const events = [];
  const r = state.player;
  const fwdX = -Math.sin(r.yaw);
  const fwdZ = -Math.cos(r.yaw);
  state.time += safeDt;
  if ((state.lastStuntTimer || 0) > 0) {
    state.lastStuntTimer = Math.max(0, state.lastStuntTimer - safeDt);
    if (state.lastStuntTimer === 0) state.lastStuntLabel = '';
  }

  for (const c of state.constructs) {
    if (c.type === 'boost' && Math.hypot(r.x - c.x, r.z - c.z) < 3.8 && Math.abs(r.y - (c.y || 0)) < 1.5) {
      r.nitro = r.maxNitro;
      events.push({ type: 'boost_pad', fwdX, fwdZ });
    } else if (c.type === 'ring') {
      if (c.cooldown > 0) c.cooldown -= safeDt;
      else if (Math.hypot(r.x - c.x, r.z - c.z) < 4.2 && Math.abs(r.y - (c.y || 5.5)) < 3.6) {
        c.cooldown = 2.0;
        r.nitro = r.maxNitro;
        state.stuntScore += 500;
        state.lastStuntLabel = 'SKY RING +500';
        state.lastStuntTimer = 2.0;
        events.push({ type: 'ring_bonus' });
      }
    } else if (c.type === 'evstation') {
      if ((c.cooldown || 0) > 0) c.cooldown -= safeDt;
      if (Math.hypot(r.x - c.x, r.z - c.z) < 5.5 && Math.abs(r.y - (c.y || 0)) < 3.0) {
        r.nitro = Math.min(r.maxNitro || 100, r.nitro + 45 * safeDt);
        state.lastStuntLabel = '⚡ EV NITRO RECHARGE';
        state.lastStuntTimer = 1.2;
        if ((c.cooldown || 0) <= 0) {
          c.cooldown = 1.2;
          events.push({ type: 'boost_pad', fwdX, fwdZ });
        }
      }
    } else if (c.type === 'billboard' && !c.hit) {
      if (r.speed > 7 && Math.hypot(r.x - c.x, r.z - c.z) < 4.5 && Math.abs(r.y - (c.y || 0)) < 5.0) {
        c.hit = true;
        state.stuntScore += 150;
        state.lastStuntLabel = '💥 BILLBOARD SMASH +150';
        state.lastStuntTimer = 2.0;
        events.push({ type: 'smash_bonus' });
      }
    } else if (c.type === 'jumppad') {
      if ((c.cooldown || 0) > 0) c.cooldown -= safeDt;
      else if (Math.hypot(r.x - c.x, r.z - c.z) < 3.4 && Math.abs(r.y - (c.y || 0)) < 1.8) {
        c.cooldown = 0.65;
        r.vy = 18.5;
        r.grounded = false;
        r.nitro = Math.min(r.maxNitro || 100, r.nitro + 25);
        state.stuntScore += 250;
        state.lastStuntLabel = 'JUMP PAD +250';
        state.lastStuntTimer = 2.0;
        events.push({ type: 'ramp_launch', vy: 18.5 });
      }
    } else if (c.type === 'sweeper') {
      if ((c.cooldown || 0) > 0) c.cooldown -= safeDt;
      else if (Math.hypot(r.x - c.x, r.z - c.z) < 4.8 && Math.abs(r.y - (c.y || 0)) < 2.2) {
        c.cooldown = 0.7;
        state.lastStuntLabel = 'SWEEPER HIT!';
        state.lastStuntTimer = 1.6;
        const dx = r.x - c.x;
        const dz = r.z - c.z;
        const len = Math.hypot(dx, dz) || 1;
        events.push({ type: 'smash_bonus', pushX: (dx / len) * 14, pushZ: (dz / len) * 14 });
      }
    }
  }

  const rc = state.race;
  if (rc) {
    if (rc.active) {
      rc.sampleTimer += safeDt;
      if (rc.sampleTimer >= 0.1) {
        rc.sampleTimer = 0;
        rc.currentSamples.push({ t: (state.time - rc.lapStartTime) * 1000, x: r.x, y: r.y, z: r.z, yaw: r.yaw });
      }
    }
    const checkpoints = state.constructs.filter((c) => c.type === 'checkpoint');
    for (const c of state.constructs) {
      if (c.type === 'checkpoint' && Math.hypot(r.x - c.x, r.z - c.z) < 5.5 && Math.abs(r.y - (c.y || 0)) < 4.5) {
        if (rc.active && !rc.passedIds.includes(c.id)) {
          rc.passedIds.push(c.id);
          state.lastStuntLabel = `CHECKPOINT ${rc.passedIds.length}/${checkpoints.length}`;
          events.push({ type: 'checkpoint' });
        }
      } else if (c.type === 'startline' && Math.hypot(r.x - c.x, r.z - c.z) < 5.5 && Math.abs(r.y - (c.y || 0)) < 4.5) {
        const elapsed = (state.time - rc.lapStartTime) * 1000;
        if (!rc.active) {
          rc.active = true;
          rc.lapStartTime = state.time;
          rc.passedIds = [];
          rc.currentSamples = [];
          rc.sampleTimer = 0;
          state.lastStuntLabel = 'RACE STARTED!';
          events.push({ type: 'lap_start' });
        } else if (elapsed > 2500 && rc.passedIds.length >= checkpoints.length) {
          rc.lastLapMs = Math.round(elapsed);
          const isBest = rc.bestLapMs === 0 || rc.lastLapMs < rc.bestLapMs;
          if (isBest) {
            rc.bestLapMs = rc.lastLapMs;
            rc.bestSamples = rc.currentSamples.slice();
          }
          rc.lapStartTime = state.time;
          rc.passedIds = [];
          rc.currentSamples = [];
          rc.sampleTimer = 0;
          state.stuntScore += 500;
          state.lastStuntLabel = isBest
            ? `NEW BEST ${(rc.bestLapMs / 1000).toFixed(2)}s!`
            : `LAP ${(rc.lastLapMs / 1000).toFixed(2)}s`;
          events.push({ type: 'lap_complete' });
        }
      }
    }
  }
  return events;
}

export function sampleGhostPose(race, worldTime) {
  if (!race?.active || !race.bestSamples || race.bestSamples.length < 2) return null;
  const elapsedMs = (worldTime - race.lapStartTime) * 1000;
  const samples = race.bestSamples;
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (elapsedMs >= a.t && elapsedMs <= b.t) {
      const alpha = (elapsedMs - a.t) / Math.max(1, b.t - a.t);
      return {
        x: a.x + (b.x - a.x) * alpha,
        y: a.y + (b.y - a.y) * alpha,
        z: a.z + (b.z - a.z) * alpha,
        yaw: a.yaw + (b.yaw - a.yaw) * alpha,
      };
    }
  }
  return null;
}

export function generateProceduralTrack(seed = Date.now()) {
  let s = Math.abs(seed | 0) || 1;
  const rand = () => {
    s = (s * 1664525 + 1013904223) | 0;
    return ((s >>> 0) % 10000) / 10000;
  };

  const pieces = [];
  const roadPts = [];
  const count = 24;
  const baseR = 52 + rand() * 16;
  const lobePhase = rand() * Math.PI * 2;
  const lobeAmp = 10 + rand() * 8;
  for (let i = 0; i <= count; i++) {
    const a = (i / count) * Math.PI * 2;
    const rad = baseR + Math.sin(a * 3 + lobePhase) * lobeAmp;
    roadPts.push({
      x: Number((Math.cos(a) * rad - (baseR + Math.sin(lobePhase) * lobeAmp)).toFixed(1)),
      y: 0.16,
      z: Number((Math.sin(a) * rad).toFixed(1)),
    });
  }
  pieces.push({ type: 'road', width: 7.4, points: roadPts });

  const tangentYaw = (idx) => {
    const a = roadPts[idx % count];
    const b = roadPts[(idx + 1) % count];
    return Number(Math.atan2(-(b.x - a.x), -(b.z - a.z)).toFixed(2));
  };

  // Start/Finish + 2 checkpoints for instant lap timing & ghost racing
  pieces.push({ type: 'startline', x: roadPts[0].x, y: 0, z: roadPts[0].z, yaw: tangentYaw(0) });
  pieces.push({ type: 'checkpoint', x: roadPts[8].x, y: 0, z: roadPts[8].z, yaw: tangentYaw(8) });
  pieces.push({ type: 'checkpoint', x: roadPts[16].x, y: 0, z: roadPts[16].z, yaw: tangentYaw(16) });

  // Fast boosts, tunnel, ramp + sky ring jump
  pieces.push({ type: 'boost', x: roadPts[3].x, y: 0, z: roadPts[3].z, yaw: tangentYaw(3) });
  pieces.push({ type: 'tunnel', x: roadPts[12].x, y: 0, z: roadPts[12].z, yaw: tangentYaw(12) });
  pieces.push({ type: 'boost', x: roadPts[18].x, y: 0, z: roadPts[18].z, yaw: tangentYaw(18) });
  const rYaw = tangentYaw(20);
  pieces.push({ type: 'ramp', x: roadPts[20].x, y: 0, z: roadPts[20].z, yaw: rYaw, width: 6.5, length: 10, height: 3.6 });
  pieces.push({
    type: 'ring',
    x: Number((roadPts[20].x - Math.sin(rYaw) * 14).toFixed(1)),
    y: 6.2,
    z: Number((roadPts[20].z - Math.cos(rYaw) * 14).toFixed(1)),
    yaw: rYaw,
  });

  // Infield paddock, grandstands, and fountain
  const cx = Number((-(baseR + Math.sin(lobePhase) * lobeAmp)).toFixed(1));
  pieces.push({ type: 'fountain', x: cx, y: 0, z: 0, yaw: 0 });
  pieces.push({ type: 'paddock', x: cx + 14, y: 0, z: -12, yaw: 0.2 });
  pieces.push({ type: 'grandstand', x: 14, y: 0, z: -10, yaw: -Math.PI * 0.5 });

  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.25;
    const rOut = baseR + 28 + rand() * 18;
    const bx = cx + Math.cos(a) * rOut;
    const bz = Math.sin(a) * rOut;
    const kind = i % 4 === 0 ? 'tower' : i % 4 === 1 ? 'skyscraper' : i % 4 === 2 ? 'park' : 'plaza';
    pieces.push({
      type: kind,
      x: Number(bx.toFixed(1)),
      y: 0,
      z: Number(bz.toFixed(1)),
      yaw: Number((rand() * Math.PI).toFixed(2)),
      ...(kind === 'skyscraper' || kind === 'tower' ? { height: Math.round(30 + rand() * 24) } : {}),
    });
  }
  return pieces;
}

/**
 * Snap a point to the nearest existing road endpoint (or own loop start) within maxDist.
 */
export function snapToRoadEndpoint(constructs, pt, maxDist = 7.5, extraPts = null) {
  let best = null;
  let bestD = maxDist;
  const checkPt = (cand) => {
    if (!cand) return;
    const d = Math.hypot((cand.x || 0) - pt.x, (cand.z || 0) - pt.z);
    if (d < bestD) {
      bestD = d;
      best = { x: cand.x, y: cand.y ?? pt.y, z: cand.z };
    }
  };
  for (const c of constructs || []) {
    if (c.type !== 'road' || !Array.isArray(c.points) || c.points.length === 0) continue;
    checkPt(c.points[0]);
    checkPt(c.points[c.points.length - 1]);
  }
  if (Array.isArray(extraPts) && extraPts.length >= 4) {
    checkPt(extraPts[0]);
  }
  return best || pt;
}

/**
 * Centripetal Catmull-Rom spline smoothing for hand-drawn road strokes.
 * Eliminates jagged corners without overshooting, preserves exact start/end points,
 * and caps output length safely below MAX_ROAD_POINTS (250).
 */
export function smoothRoadPoints(rawPts, maxPoints = 200) {
  if (!Array.isArray(rawPts) || rawPts.length < 3) return rawPts || [];
  const pts = rawPts;
  const n = pts.length;
  const sub = n > 50 ? 2 : 3;
  const out = [];

  const tj = (ti, p0, p1) => {
    const dx = p1.x - p0.x;
    const dy = (p1.y || 0) - (p0.y || 0);
    const dz = p1.z - p0.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    return ti + Math.pow(Math.max(0.05, d), 0.5);
  };

  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];

    const t0 = 0;
    const t1 = tj(t0, p0, p1);
    const t2 = tj(t1, p1, p2);
    const t3 = tj(t2, p2, p3);

    for (let s = 0; s < sub; s++) {
      const t = t1 + ((t2 - t1) * s) / sub;
      const interp = (a, b, ta, tb) => {
        const denom = tb - ta;
        if (Math.abs(denom) < 1e-5) return a;
        const w = (t - ta) / denom;
        return {
          x: a.x + (b.x - a.x) * w,
          y: (a.y || 0.16) + ((b.y || 0.16) - (a.y || 0.16)) * w,
          z: a.z + (b.z - a.z) * w,
        };
      };
      const A1 = interp(p0, p1, t0, t1);
      const A2 = interp(p1, p2, t1, t2);
      const A3 = interp(p2, p3, t2, t3);
      const B1 = interp(A1, A2, t0, t2);
      const B2 = interp(A2, A3, t1, t3);
      const C = interp(B1, B2, t1, t2);
      out.push({
        x: Number(C.x.toFixed(2)),
        y: Number(C.y.toFixed(2)),
        z: Number(C.z.toFixed(2)),
      });
    }
  }
  const last = pts[n - 1];
  out.push({ x: last.x, y: last.y ?? 0.16, z: last.z });
  out[0] = { x: pts[0].x, y: pts[0].y ?? 0.16, z: pts[0].z };

  if (out.length <= maxPoints) return out;
  const sampled = [out[0]];
  const step = (out.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) sampled.push(out[Math.round(i * step)]);
  sampled.push(out[out.length - 1]);
  return sampled;
}

/**
 * Generate non-overlapping streetlights, grandstands, parks, and skyline towers around existing roads.
 */
export function autoDecorateCity(constructs) {
  const existing = [...(constructs || [])];
  const added = [];
  const roads = existing.filter((c) => c.type === 'road' && Array.isArray(c.points) && c.points.length >= 2);
  if (roads.length === 0) return added;

  const isClearOfRoads = (x, z, pad = 11) => {
    for (const r of roads) {
      const halfW = (r.width || 6.4) * 0.5 + pad;
      for (let i = 0; i < r.points.length - 1; i++) {
        const a = r.points[i];
        const b = r.points[i + 1];
        const vx = b.x - a.x;
        const vz = b.z - a.z;
        const len2 = vx * vx + vz * vz;
        const t = len2 > 0.001 ? Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / len2)) : 0;
        const px = a.x + vx * t;
        const pz = a.z + vz * t;
        if (Math.hypot(x - px, z - pz) < halfW) return false;
      }
    }
    return true;
  };

  const tryPlace = (piece, roadPad = 9) => {
    if (!isClearOfRoads(piece.x, piece.z, roadPad)) return false;
    const check = validatePiecePlacement(existing, piece);
    if (!check.valid) return false;
    existing.push(piece);
    added.push(piece);
    return true;
  };

  // Roadside streetlights & grandstands along road segments
  for (const r of roads) {
    const step = Math.max(1, Math.floor(r.points.length / 6));
    for (let i = 0; i < r.points.length - 1; i += step) {
      const a = r.points[i];
      const b = r.points[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 3) continue;
      const nx = -dz / len;
      const nz = dx / len;
      const yaw = Number(Math.atan2(-dx, -dz).toFixed(2));
      const side = (i % 2 === 0 ? 1 : -1) * ((r.width || 6.4) * 0.5 + 3.2);
      tryPlace({
        type: 'streetlight',
        x: Number((a.x + nx * side).toFixed(1)),
        y: 0,
        z: Number((a.z + nz * side).toFixed(1)),
        yaw,
      }, 1.8);
    }
  }

  // Compute road bounds center for outer city ring
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const r of roads) {
    for (const pt of r.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.z < minZ) minZ = pt.z;
      if (pt.z > maxZ) maxZ = pt.z;
    }
  }
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const radius = Math.max(45, Math.hypot(maxX - minX, maxZ - minZ) * 0.52 + 18);

  const ringTypes = ['skyscraper', 'tower', 'park', 'grandstand', 'skyscraper', 'paddock', 'plaza', 'tower'];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const rDist = radius + (i % 3) * 10;
    const kind = ringTypes[i % ringTypes.length];
    const px = Number((cx + Math.cos(a) * rDist).toFixed(1));
    const pz = Number((cz + Math.sin(a) * rDist).toFixed(1));
    const yaw = Number(Math.atan2(cx - px, cz - pz).toFixed(2));
    tryPlace({
      type: kind,
      x: px,
      y: 0,
      z: pz,
      yaw,
      ...(kind === 'skyscraper' || kind === 'tower' ? { height: 32 + (i % 4) * 9 } : {}),
    }, 10);
  }
  return added;
}
