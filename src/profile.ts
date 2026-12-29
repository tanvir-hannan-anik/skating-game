import { cleanAvatar, FACE_MAX, FACE_PX } from '../shared/avatar';
/** Name and picture, both optional, kept on this device. They leave it when a finished run goes to the leaderboard or the player joins a room. */
const NAME = 'ember.name', FACE = 'ember.face', MET = 'ember.hello';
export const profile = () => ({ name: localStorage.getItem(NAME) ?? '', face: cleanAvatar(localStorage.getItem(FACE)) });
export function saveProfile(name: string, face: string | null) { const n = [...name.trim()].slice(0, 16).join(''); n ? localStorage.setItem(NAME, n) : localStorage.removeItem(NAME); face ? localStorage.setItem(FACE, face) : localStorage.removeItem(FACE); }
export const met = () => !!localStorage.getItem(MET), greet = () => localStorage.setItem(MET, '1');
/** Square-crops and shrinks a chosen photo. Drawing it afresh also drops location and camera data stored in the file. */
export async function shrinkPhoto(f: Blob): Promise<string> {
  const url = URL.createObjectURL(f); try {
    const img = new Image(); img.src = url; await img.decode(); const s = Math.min(img.naturalWidth, img.naturalHeight); if (!s) throw new Error('empty'); const c = document.createElement('canvas'); c.width = c.height = FACE_PX; const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, FACE_PX, FACE_PX); x.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) * 0.35, s, s, 0, 0, FACE_PX, FACE_PX);
    for (const t of ['image/webp', 'image/jpeg']) for (const q of [0.85, 0.7, 0.5]) { const d = c.toDataURL(t, q); if (d.startsWith(`data:${t}`) && d.length <= FACE_MAX && cleanAvatar(d)) return d; } throw new Error('size');
  } catch { throw new Error("That picture couldn't be read. Try a JPG or PNG."); } finally { URL.revokeObjectURL(url); }
}
