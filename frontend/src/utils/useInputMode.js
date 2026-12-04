import { useEffect, useState } from 'react';
import { safeGetItem, safeSetItem } from './storage.js';

export function detectLaptopDefault() {
  if (typeof window === 'undefined') return true;
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  return !coarse && window.innerWidth >= 768;
}

/**
 * Shared hook that separates Laptop (keyboard + mouse/trackpad) vs Touch (on-screen joystick/buttons).
 */
export function useInputMode() {
  const [isLaptop, setIsLaptop] = useState(detectLaptopDefault);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onResize = () => setIsLaptop(detectLaptopDefault());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return { isLaptop, setIsLaptop };
}

const KEYBINDS_KEY = 'dc_keybinds_v1';

export const DEFAULT_KEYBINDS = {
  forward: 'w',
  backward: 's',
  left: 'a',
  right: 'd',
  boost: ' ',
  handbrake: 'shift',
};

export function getKeybinds() {
  try {
    const raw = safeGetItem(KEYBINDS_KEY);
    if (!raw) return { ...DEFAULT_KEYBINDS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_KEYBINDS };
    return {
      forward: typeof parsed.forward === 'string' ? parsed.forward.toLowerCase() : DEFAULT_KEYBINDS.forward,
      backward: typeof parsed.backward === 'string' ? parsed.backward.toLowerCase() : DEFAULT_KEYBINDS.backward,
      left: typeof parsed.left === 'string' ? parsed.left.toLowerCase() : DEFAULT_KEYBINDS.left,
      right: typeof parsed.right === 'string' ? parsed.right.toLowerCase() : DEFAULT_KEYBINDS.right,
      boost: typeof parsed.boost === 'string' ? parsed.boost.toLowerCase() : DEFAULT_KEYBINDS.boost,
      handbrake: typeof parsed.handbrake === 'string' ? parsed.handbrake.toLowerCase() : DEFAULT_KEYBINDS.handbrake,
    };
  } catch {
    return { ...DEFAULT_KEYBINDS };
  }
}

export function setKeybinds(next) {
  const merged = { ...DEFAULT_KEYBINDS, ...next };
  safeSetItem(KEYBINDS_KEY, JSON.stringify(merged));
  return merged;
}

export function resetKeybinds() {
  safeSetItem(KEYBINDS_KEY, JSON.stringify(DEFAULT_KEYBINDS));
  return { ...DEFAULT_KEYBINDS };
}

export function formatKeyLabel(key) {
  if (!key) return '?';
  if (key === ' ') return 'SPACE';
  return String(key).toUpperCase();
}

const PREVENTED_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ']);

/**
 * Industry-standard keyboard controller hook for browser/laptop games:
 * - Prevents Space & Arrow keys from scrolling or re-clicking focused buttons
 * - Resets all held keys on window blur / tab switch (no stuck keys)
 */
export function useGameKeyboard(inputRef, { spaceField = 'jump', shiftField = 'boost', keybinds = DEFAULT_KEYBINDS, onExtraKey } = {}) {
  useEffect(() => {
    const kb = { ...DEFAULT_KEYBINDS, ...(keybinds || {}) };
    const resetAll = () => {
      const inp = inputRef.current;
      if (!inp) return;
      inp.forward = false;
      inp.backward = false;
      inp.left = false;
      inp.right = false;
      inp.moveX = 0;
      inp.moveY = 0;
      if (spaceField) inp[spaceField] = false;
      if (shiftField) inp[shiftField] = false;
    };

    const handleKey = (down) => (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (down && PREVENTED_KEYS.has(e.key)) e.preventDefault();

      const k = e.key.toLowerCase();
      const inp = inputRef.current;
      if (!inp) return;
      if (k === kb.forward || e.key === 'ArrowUp') inp.forward = down;
      if (k === kb.backward || e.key === 'ArrowDown') inp.backward = down;
      if (k === kb.left || e.key === 'ArrowLeft') inp.left = down;
      if (k === kb.right || e.key === 'ArrowRight') inp.right = down;
      if (k === kb.boost && spaceField) inp[spaceField] = down;
      if (k === kb.handbrake && shiftField) inp[shiftField] = down;
      if (down && onExtraKey) onExtraKey(e, k);
    };

    const kd = handleKey(true);
    const ku = handleKey(false);
    const onVis = () => { if (document.hidden) resetAll(); };

    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', resetAll);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', resetAll);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [inputRef, spaceField, shiftField, keybinds, onExtraKey]);
}

/**
 * Normalizes laptop trackpad & mouse wheel deltas so pinch/scroll zoom stays smooth.
 */
export function normalizeWheelDelta(e) {
  if (e.ctrlKey) e.preventDefault?.();
  return Math.sign(e.deltaY) * Math.min(40, Math.abs(e.deltaY));
}

const GFX_KEY = 'sk_gfx_quality';

export function getGraphicsQuality() {
  if (typeof window === 'undefined') return 'high';
  return safeGetItem(GFX_KEY) === 'eco' ? 'eco' : 'high';
}

export function setGraphicsQuality(mode) {
  const next = mode === 'eco' ? 'eco' : 'high';
  if (typeof window !== 'undefined') {
    safeSetItem(GFX_KEY, next);
    window.dispatchEvent(new CustomEvent('sk_gfx_change', { detail: next }));
  }
  return next;
}
