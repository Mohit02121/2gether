const MAX_ROOM_CODE_DIGITS = 8;
const PEER_ID_PREFIX = 'cowatch26-room-';

/** Keep only numeric digits 0-9, clamped to at most 8 digits. */
export function sanitizeRoomCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, MAX_ROOM_CODE_DIGITS);
}

/** Check that a room code is strictly numeric and 1 to 8 digits long. */
export function isValidRoomCode(code: string): boolean {
  return /^\d{1,8}$/.test(code);
}

/** Generate a random 8-digit numeric room code (10000000–99999999). */
export function generateRoomCode(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const num = 10000000 + (arr[0] % 90000000);
    return String(num);
  }
  return String(Math.floor(10000000 + Math.random() * 90000000));
}

/** Format an 8-digit code as "4829 1034" for readability; shorter codes stay compact. */
export function formatRoomCode(code: string): string {
  const clean = sanitizeRoomCode(code);
  if (clean.length === 8) {
    return `${clean.slice(0, 4)} ${clean.slice(4)}`;
  }
  return clean;
}

/** Convert a numeric room code into a collision-resistant PeerJS peer ID. */
export function toPeerJsRoomId(code: string): string {
  return `${PEER_ID_PREFIX}${sanitizeRoomCode(code)}`;
}
