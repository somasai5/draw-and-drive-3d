/**
 * drawCarGeometry.js — Freehand Stroke Smoothing, Simplification & 3D Car Normalization
 *
 * Converts any player freehand drawing into a clean, closed, normalized 2D car profile
 * (facing -Z in 3D, so side-view X = -Z, Y = height) plus auto-placed wheel axles & roof mount.
 */

export const CAR_PAINTS = [
  { id: 'cobalt', name: 'Cobalt Blue', hex: '#2563eb', accent: '#38bdf8' },
  { id: 'crimson', name: 'Crimson Red', hex: '#dc2626', accent: '#fb7185' },
  { id: 'solar', name: 'Solar Gold', hex: '#d97706', accent: '#fde047' },
  { id: 'emerald', name: 'Neon Green', hex: '#059669', accent: '#34d399' },
  { id: 'obsidian', name: 'Obsidian', hex: '#1e293b', accent: '#a855f7' },
];

// Default starter drawing (sleek coupe silhouette in normalized 0..1 pad coords)
export const CAR_LIVERIES = [
  { id: 'stripe', label: 'Stripe' },
  { id: 'cyber', label: 'Cyber' },
  { id: 'number', label: '#01' },
  { id: 'none', label: 'Clean' },
];

export const STARTER_STROKES = {
  coupe: [
    { x: 0.16, y: 0.65 },
    { x: 0.2, y: 0.48 },
    { x: 0.36, y: 0.44 },
    { x: 0.46, y: 0.3 },
    { x: 0.66, y: 0.3 },
    { x: 0.78, y: 0.46 },
    { x: 0.86, y: 0.54 },
    { x: 0.85, y: 0.66 },
    { x: 0.18, y: 0.67 },
  ],
  truck: [
    { x: 0.15, y: 0.66 },
    { x: 0.15, y: 0.42 },
    { x: 0.38, y: 0.42 },
    { x: 0.42, y: 0.26 },
    { x: 0.7, y: 0.26 },
    { x: 0.76, y: 0.44 },
    { x: 0.86, y: 0.46 },
    { x: 0.86, y: 0.66 },
  ],
};

function perpDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function simplifyRDP(points, epsilon = 0.014) {
  if (points.length <= 3) return points;
  let maxDist = 0;
  let index = 0;
  const end = points.length - 1;
  for (let i = 1; i < end; i++) {
    const d = perpDist(points[i], points[0], points[end]);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > epsilon) {
    const left = simplifyRDP(points.slice(0, index + 1), epsilon);
    const right = simplifyRDP(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [points[0], points[end]];
}

/**
 * Chaikin corner-cutting smooth pass for organic, non-jagged car curves.
 */
export function smoothClosedPoints(points, iterations = 2) {
  let pts = points;
  for (let iter = 0; iter < iterations; iter++) {
    if (pts.length < 3) break;
    const next = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    pts = next;
  }
  return pts;
}

/**
 * Process raw normalized [0..1] draw pad points into a 3D-ready car profile:
 * - Returns { valid, reason, profile2D, stats, frontX, rearX, roofY }
 *   where profile2D is centered around x=0 (length ~3.2m), y>=0 (height up to ~1.5m).
 */
export function buildCarProfileFromStroke(rawPoints) {
  if (!Array.isArray(rawPoints) || rawPoints.length < 5) {
    return { valid: false, reason: 'Draw a longer continuous car shape!' };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of rawPoints) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const w = maxX - minX;
  const h = maxY - minY;
  if (w < 0.08 || h < 0.05) {
    return { valid: false, reason: 'Shape is too small — draw a bigger car!' };
  }

  const simplified = simplifyRDP(rawPoints, 0.015);
  const smoothed = smoothClosedPoints(simplified, 1);

  // Normalize into 3D side-profile coords:
  // Target length ~ 3.2 units (-1.6 to +1.6), height scaled proportionally (max 1.55)
  const targetLen = 3.2;
  const scale = targetLen / w;
  const scaledH = Math.min(1.6, Math.max(0.55, h * scale));
  const yScale = scaledH / h;

  const profile2D = smoothed.map((p) => ({
    // Draw pad: left (minX) -> rear (+1.6 in Z), right (maxX) -> front (-1.6 in Z)
    x: (p.x - (minX + w * 0.5)) * scale,
    // Draw pad Y is top-down, 3D Y is bottom-up
    y: (maxY - p.y) * yScale,
  }));

  // Compute signed shoelace area to ensure consistent winding & derive mass
  let area = 0;
  for (let i = 0; i < profile2D.length; i++) {
    const a = profile2D[i];
    const b = profile2D[(i + 1) % profile2D.length];
    area += a.x * b.y - b.x * a.y;
  }
  area = Math.abs(area) * 0.5;
  if (area < 0.35) {
    return { valid: false, reason: 'Draw a fuller body (not just a thin line)!' };
  }

  // Derive game stats & Shape-to-Class archetype from drawn geometry!
  // Compact/sleek -> faster, Taller/larger -> heavier armor & ram power
  const massKg = Math.round(280 + area * 120);
  const topSpeed = Math.round(Math.max(115, Math.min(210, 215 - area * 16)));
  const armor = Math.round(Math.max(90, Math.min(280, 75 + area * 48)));

  const aspect = h / w;
  let carClass;
  if (aspect < 0.36 || area < 2.5) {
    carClass = { id: 'wedge', label: 'Aero Wedge', icon: '⚡', perk: '+20% Nitro Boost', boostMult: 1.2, smashMult: 1 };
  } else if (area >= 3.65) {
    carClass = { id: 'crusher', label: 'Heavy Crusher', icon: '🔨', perk: '2× Smash Score', boostMult: 1, smashMult: 2 };
  } else if (area < 3.1) {
    carClass = { id: 'buggy', label: 'Stunt Buggy', icon: '🌀', perk: '+10% Boost & Agile', boostMult: 1.1, smashMult: 1 };
  } else {
    carClass = { id: 'gt', label: 'Street GT', icon: '🏁', perk: '+5% Top Boost', boostMult: 1.05, smashMult: 1 };
  }

  return {
    valid: true,
    profile2D,
    area: Number(area.toFixed(2)),
    roofY: Number(scaledH.toFixed(2)),
    frontAxle: 0.98,
    rearAxle: -0.98,
    liveryId: 'stripe',
    carClass,
    stats: {
      massKg,
      topSpeed,
      armor,
    },
  };
}
