import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeTrackCode, encodeTrackCode, safeGetItem, safeSetItem } from './storage.js';

test('encodeTrackCode and decodeTrackCode round-trip versioned track data with UTF-8 names', () => {
  const pieces = [{ type: 'ramp', x: 10, y: 0, z: -5 }];
  const code = encodeTrackCode(pieces, 'Neon Drift 🏎️');
  const decoded = decodeTrackCode(code);
  assert.equal(decoded.version, 1);
  assert.equal(decoded.name, 'Neon Drift 🏎️');
  assert.deepEqual(decoded.pieces, pieces);
});

test('decodeTrackCode accepts legacy array-only track codes', () => {
  const legacyCode = Buffer.from(JSON.stringify([{ type: 'boost', x: 0, y: 0, z: 0 }]), 'utf8').toString('base64');
  const decoded = decodeTrackCode(legacyCode);
  assert.equal(decoded.version, 0);
  assert.equal(decoded.pieces.length, 1);
  assert.equal(decoded.pieces[0].type, 'boost');
});

test('decodeTrackCode rejects invalid track payloads', () => {
  const badCode = Buffer.from(JSON.stringify({ hello: 'world' }), 'utf8').toString('base64');
  assert.throws(() => decodeTrackCode(badCode));
});

test('safeGetItem and safeSetItem never throw when window/localStorage is unavailable', () => {
  assert.equal(safeGetItem('missing', 'fallback'), 'fallback');
  assert.equal(safeSetItem('key', 'val'), false);
});
