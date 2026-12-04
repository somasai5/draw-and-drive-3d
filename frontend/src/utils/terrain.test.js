import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addTerrainSculpt,
  clearTerrainSculpts,
  getTerrainHeightAt,
  getTerrainSculpts,
} from './terrain.js';

test('terrain sculpt stamps raise and lower terrain height smoothly and can be cleared', () => {
  clearTerrainSculpts();
  assert.equal(getTerrainHeightAt(0, 0), 0);

  addTerrainSculpt(0, 0, 5, 20);
  assert.equal(getTerrainSculpts().length, 1);
  assert.equal(getTerrainHeightAt(0, 0), 5);
  assert.ok(getTerrainHeightAt(10, 0) > 0 && getTerrainHeightAt(10, 0) < 5);
  assert.equal(getTerrainHeightAt(25, 0), 0);

  addTerrainSculpt(0, 0, -3, 20);
  assert.equal(getTerrainHeightAt(0, 0), 2);

  clearTerrainSculpts();
  assert.equal(getTerrainHeightAt(0, 0), 0);
});
