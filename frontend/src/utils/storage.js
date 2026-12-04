/** Safe localStorage helpers that never throw in restricted/private contexts. */
export function safeGetItem(key, fallback = null) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const val = window.localStorage.getItem(key);
    return val === null ? fallback : val;
  } catch {
    return fallback;
  }
}

export function safeSetItem(key, value) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(key, String(value));
    return true;
  } catch {
    return false;
  }
}

export const TRACK_CODE_VERSION = 1;

/** Encode a track array into a versioned UTF-8 safe base64 string. */
export function encodeTrackCode(pieces, name = 'Custom Track') {
  const payload = {
    v: TRACK_CODE_VERSION,
    name: String(name || 'Custom Track').trim().slice(0, 36) || 'Custom Track',
    pieces: Array.isArray(pieces) ? pieces : [],
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

/** Decode a UTF-8 base64 track code (supports both v1 object and legacy array). */
export function decodeTrackCode(code) {
  const binary = atob(String(code || '').trim());
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const parsed = JSON.parse(new TextDecoder().decode(bytes));
  if (Array.isArray(parsed)) {
    return { version: 0, name: 'Imported Track', pieces: parsed };
  }
  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.pieces)) {
    return {
      version: Number(parsed.v || parsed.version) || 1,
      name: String(parsed.name || 'Imported Track').trim().slice(0, 36) || 'Imported Track',
      pieces: parsed.pieces,
    };
  }
  throw new Error('Invalid track code format');
}
