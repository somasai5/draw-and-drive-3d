import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizePiece, sanitizePieceList } from './pieceSanitizer.js';

test('client sanitizePiece preserves y: 0 and clamps Infinity/out-of-bounds like server', () => {
  const road = sanitizePiece({
    type: 'road',
    width: 100,
    points: [
      { x: 10, y: 0, z: 20 },
      { x: Infinity, z: -99999 },
    ],
  });
  assert.ok(road);
  assert.equal(road.width, 16);
  assert.equal(road.points[0].y, 0);
  assert.equal(road.points[1].x, 0);
  assert.equal(road.points[1].y, 0.16);
  assert.equal(road.points[1].z, -2000);
});

test('sanitizePieceList drops invalid items and caps list length', () => {
  const list = sanitizePieceList([
    { type: 'invalid', x: 0, z: 0 },
    { type: 'jumppad', x: 5, y: 0, z: 10 },
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0].type, 'jumppad');
});
