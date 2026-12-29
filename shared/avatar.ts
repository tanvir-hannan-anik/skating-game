/** A leaderboard picture: one of the riders, or a small photo the browser has already cropped and re-encoded. Used by the game, the Worker and the admin page. */
export const FACES = ['kai', 'mika', 'toma', 'yuki', 'sora', 'rin'] as const, FACE_PX = 96, FACE_MAX = 12_000;
const PHOTO = /^data:image\/(webp|jpeg);base64,([A-Za-z0-9+/]{40,}={0,2})$/;
export function cleanAvatar(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > FACE_MAX) return null; if (v.startsWith('face:')) return (FACES as readonly string[]).includes(v.slice(5)) ? v : null;
  const m = PHOTO.exec(v); if (!m) return null; let h: string; try { h = atob(m[2].slice(0, 24)); } catch { return null; } // the bytes must be the kind of picture they claim to be
  return m[1] === 'webp' ? (h.startsWith('RIFF') && h.slice(8, 12) === 'WEBP' ? v : null) : h.charCodeAt(0) === 0xff && h.charCodeAt(1) === 0xd8 && h.charCodeAt(2) === 0xff ? v : null;
}
