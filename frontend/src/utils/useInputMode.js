import { useEffect, useState } from 'react';
import { safeGetItem, safeSetItem } from './storage';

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

const PREVENTED_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ']);

/**
 * Industry-standard keyboard controller hook for browser/laptop games:
 * - Prevents Space & Arrow keys from scrolling or re-clicking focused buttons
 * - Resets all held keys on window blur / tab switch (no stuck keys)
 */
export function useGameKeyboard(inputRef, { spaceField = 'jump', shiftField = 'boost', onExtraKey } = {}) {
  useEffect(() => {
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
      if (k === 'w' || e.key === 'ArrowUp') inp.forward = down;
      if (k === 's' || e.key === 'ArrowDown') inp.backward = down;
      if (k === 'a' || e.key === 'ArrowLeft') inp.left = down;
      if (k === 'd' || e.key === 'ArrowRight') inp.right = down;
      if (e.key === ' ' && spaceField) inp[spaceField] = down;
      if (e.key === 'Shift' && shiftField) inp[shiftField] = down;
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
  }, [inputRef, spaceField, shiftField, onExtraKey]);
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
