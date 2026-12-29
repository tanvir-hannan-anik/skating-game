/** Small gaps in older phone browsers (iOS 14 and 15, Samsung Internet before 16). Must be imported before anything else. */
if (typeof AbortSignal !== 'undefined' && !AbortSignal.timeout) (AbortSignal as any).timeout = (ms: number) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
if (typeof crypto !== 'undefined' && !crypto.randomUUID) (crypto as any).randomUUID = () => { const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };
export {};
