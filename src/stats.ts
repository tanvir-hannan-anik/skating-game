import { PULSE, type Pulse, type RunNote } from '../shared/stats';
import { boardName } from './board';
/** Tells the admin's analytics who is here and what they play. Small notes, never waited for: a lost one is made good by the next. */
const rid = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
type Note = RunNote & { t0: number };
let visitor = '', visit = '', seen = 0, from = '', model = '', osv = '', brave = false, on = false, sending = false, soon = 0, last = 0, run: Note | undefined; const runs: Note[] = [];
const save = () => { seen = Date.now(); try { sessionStorage.setItem('ember.visit', JSON.stringify([visit, seen])); } catch { /* private window */ } };
/** A reload carries on the same visit; half an hour away makes a new one. */
function visitNow() { if (visit && Date.now() - seen > 1_800_000) { visit = ''; runs.length = 0; if (run) { run = { ...run, id: rid(), t0: Date.now(), secs: 0 }; runs.push(run); } } visit ||= rid(); save(); }
const body = (): Pulse => ({ v: visitor, s: visit, name: boardName(), state: document.hidden ? 'away' : run ? 'play' : 'menu', from, model, osv, touch: navigator.maxTouchPoints > 1, brave, runs: runs.slice(-8).map(({ t0, ...r }) => ({ ...r, ago: Math.round((Date.now() - t0) / 1000) })) });
async function send() {
  if (!on || sending) return; sending = true; last = Date.now(); visitNow(); const b = body();
  try { const r = await fetch('/api/pulse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b), keepalive: true, signal: AbortSignal.timeout(9000) }); if (r.ok) for (const x of b.runs) if (x.end !== 'live') { const i = runs.findIndex((n) => n.id === x.id && n.score === x.score); if (i >= 0) runs.splice(i, 1); } } catch { /* next time */ }
  sending = false;
}
const nudge = () => { clearTimeout(soon); soon = window.setTimeout(() => (sending ? nudge() : void send()), 600); };
export const stats = {
  /** `active` says whether the clock of the current run should count this second. */
  start(active: () => boolean) {
    if (on) return; try { visitor = localStorage.getItem('ember.visitor') ?? ''; if (!/^[a-f0-9]{24}$/.test(visitor)) localStorage.setItem('ember.visitor', (visitor = rid())); const [id, t] = JSON.parse(sessionStorage.getItem('ember.visit') ?? '[]'); if (id && Date.now() - t < 1_800_000) { visit = id; seen = t; } } catch { visitor ||= rid(); }
    const q = new URLSearchParams(location.search); try { const h = document.referrer ? new URL(document.referrer).hostname : ''; from = q.has('room') ? 'room' : q.get('utm_source') ?? (h && h !== location.hostname ? h.replace(/^www\./, '') : q.has('fbclid') ? 'facebook' : ''); } catch { /* odd referrer */ }
    on = true; const n = navigator as any; void Promise.race([Promise.all([n.userAgentData?.getHighEntropyValues?.(['model', 'platformVersion']), n.brave?.isBrave?.()]), new Promise<undefined>((r) => setTimeout(r, 1500))]).then((x) => { model = x?.[0]?.model ?? ''; osv = x?.[0]?.platformVersion ?? ''; brave = !!x?.[1]; }).catch(() => {}).then(() => { void send();
      setInterval(() => { if (document.hidden) return; if (run && active()) run.secs++; if (Date.now() - last >= PULSE) void send(); }, 1000); });
    const bye = () => { if (visit) { save(); const b = body(); b.state = 'away'; navigator.sendBeacon?.('/api/pulse', new Blob([JSON.stringify(b)], { type: 'application/json' })); } };
    document.addEventListener('visibilitychange', () => (document.hidden ? bye() : nudge())); addEventListener('pagehide', bye);
  },
  run(r: Pick<RunNote, 'mode' | 'place' | 'season' | 'rider' | 'online'>) { this.quit(); run = { ...r, id: rid(), ago: 0, secs: 0, score: 0, end: 'live', t0: Date.now() }; runs.push(run); if (runs.length > 8) runs.shift(); nudge(); },
  done(score: number, finished = true) { if (!run) return; run.score = Math.max(0, Math.round(score)); run.end = finished ? 'done' : 'quit'; run = undefined; nudge(); },
  quit(score = 0) { this.done(score, false); },
};
