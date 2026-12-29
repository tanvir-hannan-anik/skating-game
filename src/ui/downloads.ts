import { MB, pack, type PackState } from '../core/pack';
import { el } from './ui';
const LINE: Record<PackState, string> = { idle: 'Checking what is on this device.', loading: 'Downloading. You can play while it runs; it waits during a run.', paused: 'Downloads are paused.', ask: 'This connection is slow or saves data, so nothing is downloaded until you say so.', done: 'Everything is on this device. The game starts at once, even offline.', error: 'The connection dropped. What is here is kept.', full: 'This device is out of space. The rest loads when it is needed.' };
const pct = (got: number, all: number) => (all ? (got >= all ? 100 : Math.min(99, Math.floor((got / all) * 100))) : 0);
/** Menu button that shows how much of the game is on the device. */
export function downloadButton(open: () => void) { const b = el('button', { class: 'txt dlb', onclick: open }, 'Downloads'); pack.watch(b, (p) => { b.textContent = p.all && p.state !== 'done' ? `Downloads ${pct(p.got, p.all)}%` : 'Downloads'; }); return b; }
/** What is on the device and what is still coming. With `play`, shown before the first run: it goes on by itself once everything is here. */
export function downloads(close: () => void, play?: () => void) {
  const big = el('b', { class: 'dlpct' }), size = el('span', { class: 'dim' }), bar = el('i'), track = el('div', { class: 'dlbar', role: 'progressbar', 'aria-label': 'Download', 'aria-valuemin': 0, 'aria-valuemax': 100 }, bar), line = el('p', { class: 'dim', role: 'status' }), list = el('ul', { class: 'dllist' }), act = el('button', { class: 'btn' }), rows = new Map<string, { li: HTMLElement; bar: HTMLElement; t: HTMLElement }>(); let gone = false;
  const once = (f: () => void) => () => { if (!gone) { gone = true; f(); } }, leave = once(close), go = play && once(play);
  const e = el('div', { class: 'screen over' }, el('div', { class: 'panel dl' }, el('h2', {}, play ? 'Getting ready' : 'Downloads'), play && el('p', { class: 'dim', style: 'margin-bottom:12px' }, 'With everything on your device the game runs smoothly from the start.'), el('div', { class: 'dlhead' }, big, size), track, line, list, el('div', { class: 'row', style: 'margin-top:18px' }, go ? el('button', { class: 'btn hot', 'data-first': true, onclick: go }, 'Play now') : el('button', { class: 'btn hot', 'data-first': true, onclick: leave }, 'Done'), act, go && el('button', { class: 'btn', onclick: leave }, 'Back'))));
  act.onclick = () => { pack.on = pack.progress.state !== 'loading'; };
  pack.watch(e, (p) => {
    const k = pct(p.got, p.all); big.textContent = `${k}%`; size.textContent = p.all ? `${MB(p.got)} of ${MB(p.all)} MB` : ''; bar.style.width = `${k}%`; track.setAttribute('aria-valuenow', String(k)); if (line.textContent !== LINE[p.state]) line.textContent = LINE[p.state];
    act.hidden = p.state === 'done' || p.state === 'idle'; act.textContent = p.state === 'loading' ? 'Pause' : p.state === 'error' || p.state === 'full' ? 'Try again' : 'Download now';
    for (const x of p.parts) { let r = rows.get(x.name); if (!r) { const b = el('i'), t = el('small'); r = { li: el('li', {}, el('span', {}, x.name), t, el('div', { class: 'dlbar' }, b)), bar: b, t }; rows.set(x.name, r); list.append(r.li); } const full = x.got >= x.all; r.bar.style.width = `${pct(x.got, x.all)}%`; r.t.textContent = full ? `Downloaded, ${MB(x.all)} MB` : `${p.now === x.name && p.state === 'loading' ? 'Downloading, ' : ''}${MB(x.got)} of ${MB(x.all)} MB`; r.li.className = full ? 'ok' : ''; }
    if (go && p.state === 'done' && e.isConnected) go();
  });
  return e;
}
