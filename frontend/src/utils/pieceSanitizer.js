/**
 * Shared client-side piece sanitization & clamping matching backend/pieceSanitizer.js
 * so pasted tracks and snapshots stay consistent with server bounds.
 */
export const MAX_PIECES_PER_ROOM = 400;
export const MAX_ROAD_POINTS = 250;

export const ALLOWED_PIECE_TYPES = new Set([
  'road', 'ramp', 'megaramp', 'bridge', 'boost', 'jumppad', 'sweeper', 'loop', 'tunnel',
  'skyscraper', 'tower', 'helipad', 'garage', 'evstation', 'house', 'billboard',
  'plaza', 'park', 'fountain', 'streetlight',
  'ring', 'crate', 'cone', 'hydrant', 'glassgate', 'barrier', 'startline', 'checkpoint', 'grandstand', 'paddock',
]);

export function finiteNum(val, fallback = 0, min = -2000, max = 2000) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function finiteOpt(val, min = 0.2, max = 400) {
  if (val === null || val === undefined || val === '') return undefined;
  const n = Number(val);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(min, Math.min(max, n));
}

export function sanitizePiece(raw) {
  if (!raw || typeof raw !== 'object' || !ALLOWED_PIECE_TYPES.has(raw.type)) return null;
  const piece = { type: raw.type };

  if (raw.type === 'road') {
    if (!Array.isArray(raw.points) || raw.points.length < 2) return null;
    piece.points = raw.points.slice(0, MAX_ROAD_POINTS).map((rawPt) => {
      const pt = rawPt && typeof rawPt === 'object' ? rawPt : {};
      const hasY = pt.y !== null && pt.y !== undefined && pt.y !== '';
      return {
        x: finiteNum(pt.x, 0, -2000, 2000),
        y: hasY ? finiteNum(pt.y, 0.16, -20, 400) : 0.16,
        z: finiteNum(pt.z, 0, -2000, 2000),
      };
    });
    piece.width = finiteNum(raw.width, 5.8, 2, 16);
    if (typeof raw.theme === 'string' && raw.theme.trim()) {
      piece.theme = raw.theme.trim().slice(0, 24);
    }
  } else {
    piece.x = finiteNum(raw.x, 0, -2000, 2000);
    piece.y = finiteNum(raw.y, 0, -20, 400);
    piece.z = finiteNum(raw.z, 0, -2000, 2000);
    piece.yaw = finiteNum(raw.yaw, 0, -100, 100);
    const w = finiteOpt(raw.width, 0.2, 400);
    const d = finiteOpt(raw.depth, 0.2, 400);
    const l = finiteOpt(raw.length, 0.2, 400);
    const h = finiteOpt(raw.height, 0.2, 400);
    const r = finiteOpt(raw.radius, 0.2, 200);
    const s = finiteOpt(raw.scale, 0.25, 4);
    if (w !== undefined) piece.width = w;
    if (d !== undefined) piece.depth = d;
    if (l !== undefined) piece.length = l;
    if (h !== undefined) piece.height = h;
    if (r !== undefined) piece.radius = r;
    if (s !== undefined) piece.scale = s;
  }

  return piece;
}

export function sanitizePieceList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const raw of list.slice(0, MAX_PIECES_PER_ROOM)) {
    const clean = sanitizePiece(raw);
    if (clean) out.push(clean);
  }
  return out;
}
