import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  STARTER_STROKES,
  buildCarProfileFromStroke,
} from './drawCarGeometry.js';

describe('drawCarGeometry', () => {
  it('converts starter coupe and truck strokes into valid 3D profiles', () => {
    const coupe = buildCarProfileFromStroke(STARTER_STROKES.coupe);
    const truck = buildCarProfileFromStroke(STARTER_STROKES.truck);

    assert.equal(coupe.valid, true);
    assert.equal(truck.valid, true);
    assert.ok(coupe.profile2D.length >= 8);
    assert.ok(truck.stats.armor > coupe.stats.armor, 'larger truck body should have more armor');
    assert.ok(coupe.stats.topSpeed >= truck.stats.topSpeed, 'sleeker coupe should be faster');
    assert.ok(coupe.archetype?.label && truck.archetype?.label, 'should classify drawn car archetype');
  });

  it('rejects tiny dots or empty strokes with a clear message', () => {
    const tiny = buildCarProfileFromStroke([
      { x: 0.5, y: 0.5 },
      { x: 0.51, y: 0.51 },
      { x: 0.52, y: 0.5 },
      { x: 0.51, y: 0.49 },
      { x: 0.5, y: 0.5 },
    ]);
    assert.equal(tiny.valid, false);
    assert.ok(tiny.reason.length > 5);
  });
});
