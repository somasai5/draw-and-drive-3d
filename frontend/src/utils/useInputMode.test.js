import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_KEYBINDS, formatKeyLabel, getKeybinds } from './useInputMode.js';

test('getKeybinds returns defaults safely when localStorage is unavailable', () => {
  const kb = getKeybinds();
  assert.deepEqual(kb, DEFAULT_KEYBINDS);
});

test('formatKeyLabel formats space and letter keys cleanly', () => {
  assert.equal(formatKeyLabel(' '), 'SPACE');
  assert.equal(formatKeyLabel('w'), 'W');
  assert.equal(formatKeyLabel('shift'), 'SHIFT');
});
