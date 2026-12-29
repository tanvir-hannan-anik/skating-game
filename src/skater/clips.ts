import * as T from 'three';
import { gunzip } from './chr';
/** Motion capture sampled 20 times a second: for each bone its turn away from the resting pose, plus the hips' offset in body heights. Made by tools/citylab/props.ts. */
interface Head { fps: number; names: string[]; clips: Record<string, [number, number]> }
export interface ClipPose { /** hips: sideways, up, forward, as a share of hip height */ hip: T.Vector3; rot: Record<string, T.Quaternion> }
let head: Head | undefined, data: Int16Array | undefined, wait: Promise<void> | undefined; const a = new T.Quaternion(), K = 1 / 32767;
export const loadClips = () => (wait ??= (async () => { const b = await gunzip(await (await fetch('/assets/city/clips.bin')).arrayBuffer()), n = new DataView(b).getUint32(0, true); head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))); data = new Int16Array(b, 4 + n); })().catch((e) => { wait = undefined; throw e; }));
export const hasClip = (n: string) => !!head?.clips[n];
/** The pose `t` seconds into a clip. Loops run forward and back unless `cycle`, so there is never a jump. */
export function sample(name: string, t: number, out: ClipPose, cycle = false): boolean {
  const c = head?.clips[name]; if (!c || !data) return false; const [start, n] = c, row = (head!.names.length + 1) * 4; let f = t * head!.fps; if (cycle) f = ((f % (n - 1)) + (n - 1)) % (n - 1); else { const m = (n - 1) * 2; f = ((f % m) + m) % m; if (f > n - 1) f = m - f; } const i = Math.min(n - 2, Math.floor(f)), k = f - i, o = (start + i) * row, q = o + row;
  out.hip.set(data[o] + (data[q] - data[o]) * k, data[o + 1] + (data[q + 1] - data[o + 1]) * k, data[o + 2] + (data[q + 2] - data[o + 2]) * k).multiplyScalar(K); if (cycle) out.hip.z = 0; /* walking on the spot: whoever plays it moves the body, so nobody jumps back at the end of a round */ head!.names.forEach((nm, b) => { const s = o + 4 + b * 4, e = q + 4 + b * 4; (out.rot[nm] ??= new T.Quaternion()).set(data![s], data![s + 1], data![s + 2], data![s + 3]).normalize().slerp(a.set(data![e], data![e + 1], data![e + 2], data![e + 3]).normalize(), k); }); return true;
}
