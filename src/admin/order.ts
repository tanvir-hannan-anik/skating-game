import { DRESSES } from '../skater/dresses';
import { deckThumb } from '../skater/deckart';
import { CHARS, MODELS, PREMIUM, shift, type OutfitRow } from '../skater/wardrobe';
import { CLOTHS, DECKS, FABRICS, HAIRS, HATS } from '../skater/wardrobe-items';
import { ROADS } from '../race/roads';
import { SITES } from '../park/sites';
import { arrange, type OrderKind, type Orders } from '../../shared/order';
import type { Settings } from '../../shared/settings';
type El = (t: string, a?: Record<string, any>, ...kids: any[]) => HTMLElement; type Api = (m: string, p: string, b?: unknown) => Promise<any>;
interface Row { id: string; name: string; pic: () => HTMLElement; /** players do not see it at the moment */ away?: boolean }
/** One page for the order of everything players choose from: drag a row, press the arrows, or type its new place. Nothing changes for players until it is saved. */
export async function orderPage(el: El, api: Api, say: (e: unknown) => string): Promise<HTMLElement> {
  const [cfg, own] = await Promise.all([api('GET', 'settings'), api('GET', 'outfits')]), s = cfg.settings as Settings, rows = own.outfits as OutfitRow[];
  const img = (src: string, w: number, h: number) => () => el('img', { src: `/assets/ui/${src}.webp`, alt: '', width: w, height: h, loading: 'lazy', draggable: 'false' }), dot = (a: string, b = a) => () => el('i', { class: 'dot', style: `--a:${a || '#d8cbb4'};--b:${b || '#d8cbb4'}` });
  const fits: (Row & { rider: string })[] = [...MODELS.map((m) => { const r = rows.find((x) => x.id === m.id); return { id: m.id, rider: m.rider as string, name: r?.name ?? m.name, pic: img(`fit-${m.id}`, 48, 64), away: r?.enabled === false }; }), ...rows.filter((r) => !MODELS.some((m) => m.id === r.id) && !PREMIUM.some((p) => p.id === r.id)).map((r) => { const d = MODELS.find((m) => m.id === r.model)?.dots ?? ['#ccc', '#999']; return { id: r.id, rider: r.rider, name: r.name, pic: dot(shift(d[0], r.adj?.top), shift(d[1], r.adj?.pants)), away: !r.enabled }; })];
  const KINDS: { kind: OrderKind; tab: string; note: string; list: Row[] }[] = [
    { kind: 'road', tab: 'Roads', note: 'The first published road is also the one that opens for somebody who has never picked a road.', list: ROADS.map((r) => ({ id: r.id, name: r.name, pic: img(`road-${r.id}`, 96, 54), away: !s.roads[r.id] })) },
    { kind: 'rider', tab: 'Characters', note: 'Who a new player starts as is set on the Characters page and does not depend on this order.', list: CHARS.map((c) => ({ id: c.id, name: c.name, pic: img(`face-${c.id}`, 54, 54), away: !s.riders[c.id as keyof Settings['riders']] })) },
    { kind: 'fit', tab: 'Character outfits', note: 'Each character has an order of their own.', list: fits },
    { kind: 'dress', tab: 'Clothes for everyone', note: '', list: DRESSES.map((d) => ({ id: d.key, name: d.name, pic: img(`dress-${d.key}`, 48, 64), away: !s.dresses.includes(d.key) })) },
    { kind: 'fabric', tab: 'Animated outfits', note: '', list: FABRICS.map((f) => ({ id: f.id, name: f.name, pic: dot(...f.dots) })) },
    { kind: 'deck', tab: 'Skateboards', note: '"Rider\'s own" always stays first.', list: DECKS.slice(1).map((d) => ({ id: d.id, name: d.name, pic: () => el('img', { class: 'plank', src: deckThumb(d), alt: '', width: 20, height: 64, draggable: 'false' }) })) },
    { kind: 'hat', tab: 'Caps and hats', note: '"No hat" always stays first.', list: HATS.slice(1).map((h) => ({ id: h.id, name: h.name, pic: img(`hat-${h.id}`, 64, 48) })) },
    { kind: 'cloth', tab: 'Clothing colours', note: '"Original" always stays first.', list: CLOTHS.slice(1).map((c) => ({ id: c.id, name: c.name, pic: dot(c.hex) })) },
    { kind: 'hair', tab: 'Hair colours', note: '"Natural" always stays first.', list: HAIRS.slice(1).map((c) => ({ id: c.id, name: c.name, pic: dot(c.hex) })) },
    { kind: 'site', tab: 'Stadiums', note: 'The first stadium is also the one that is ready for somebody who has never picked one.', list: SITES.map((x) => ({ id: x.id, name: x.name, pic: img(`site-${x.id}`, 96, 54) })) },
  ];
  let saved: Orders = s.order ?? {}, draft: Orders = structuredClone(saved), at = 0, who = CHARS[0].id as string;
  const root = el('div', { class: 'stackwide' }), msg = el('span', { role: 'status' }, 'No changes'), save = el('button', { class: 'btn hot', disabled: true }, 'Save order') as HTMLButtonElement, undo = el('button', { class: 'btn', disabled: true }, 'Undo changes') as HTMLButtonElement, ol = el('ol', { class: 'order' }), tabs = el('div', { class: 'seg', role: 'group', 'aria-label': 'What to arrange' }), head = el('div', { class: 'card' });
  const K = () => KINDS[at], ids = (k: (typeof KINDS)[number]) => arrange(k.list, draft[k.kind], (r) => r.id).map((r) => r.id), same = (a?: string[], b?: string[]) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []), edited = () => KINDS.filter((k) => !same(draft[k.kind], saved[k.kind]));
  const mine = () => arrange(K().list, draft[K().kind], (r) => r.id).filter((r) => K().kind !== 'fit' || (r as (typeof fits)[0]).rider === who);
  const mark = () => { const e = edited(); save.disabled = undo.disabled = !e.length; msg.textContent = e.length ? `Not saved yet: ${e.map((k) => k.tab.toLowerCase()).join(', ')}` : 'No changes'; };
  /** Keep a new order of the rows on show; the outfits of other characters stay where they were. */
  const keep = (now: string[]) => { const k = K(), all = k.kind === 'fit' ? CHARS.flatMap((c) => (c.id === who ? now : ids(k).filter((id) => fits.find((f) => f.id === id)!.rider === c.id))) : now, plain = k.kind === 'fit' ? CHARS.flatMap((c) => fits.filter((f) => f.rider === c.id).map((f) => f.id)) : k.list.map((r) => r.id); if (same(all, plain) && k.kind !== 'rider') delete draft[k.kind]; else draft[k.kind] = all; mark(); };
  const move = (id: string, to: number, focus?: string) => { const l = mine().map((r) => r.id), from = l.indexOf(id), n = Math.min(l.length - 1, Math.max(0, to)); if (from < 0 || from === n) { paint(); return; } l.splice(from, 1); l.splice(n, 0, id); keep(l); paint(); const li = [...ol.children].find((x) => (x as HTMLElement).dataset.id === id) as HTMLElement | undefined; if (focus) { const b = li?.querySelector<HTMLButtonElement>(`[data-do=${focus}]`); (b?.disabled ? li?.querySelector<HTMLElement>('.grip') : b)?.focus(); } li?.classList.add('moved'); };
  /** Drag by the handle, with a mouse or a finger; the page scrolls along at its edges. */
  const grab = (e: PointerEvent, li: HTMLElement) => {
    if (e.button) return; e.preventDefault(); const h = e.currentTarget as HTMLElement; h.setPointerCapture(e.pointerId); li.classList.add('held'); let y = e.clientY, run = true;
    // the held row itself never leaves the page, or the browser would let go of it: its neighbours step over it instead
    const mid = (x: Element) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; }, place = () => { let moved = false; for (;;) { const a = li.previousElementSibling, b = li.nextElementSibling; if (a && y < mid(a)) li.after(a); else if (b && y > mid(b)) li.before(b); else break; moved = true; } if (moved) number(); };
    const tick = () => { if (!run) return; const edge = 90, d = y < edge ? y - edge : y > innerHeight - edge ? y - innerHeight + edge : 0; if (d) { scrollBy(0, d * 0.16); place(); } requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    const go = (x: PointerEvent) => { y = x.clientY; place(); }, end = () => { if (!run) return; run = false; h.removeEventListener('pointermove', go); li.classList.remove('held'); keep([...ol.children].map((x) => (x as HTMLElement).dataset.id!)); paint(); }; h.addEventListener('pointermove', go); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) h.addEventListener(n, end, { once: true });
  };
  const number = () => [...ol.children].forEach((x, i) => { (x.querySelector('input') as HTMLInputElement).value = String(i + 1); });
  const paint = () => {
    const k = K(), list = mine(); tabs.replaceChildren(...KINDS.map((x, i) => el('button', { 'aria-pressed': String(i === at), onclick: () => { at = i; paint(); } }, x.tab)));
    head.replaceChildren(el('div', { class: 'row' }, el('h3', { class: 'grow' }, k.tab), k.kind === 'fit' && el('select', { 'aria-label': 'Character', style: 'width:auto', onchange: (e: any) => { who = e.target.value; paint(); } }, ...CHARS.map((c) => el('option', { value: c.id, selected: c.id === who }, c.name))), el('button', { class: 'btn', disabled: !draft[k.kind], onclick: () => { delete draft[k.kind]; mark(); paint(); } }, "Back to the game's order")), el('p', { class: 'dim' }, `Drag a row by its handle, use the arrows, or type a number. Number 1 is what players see first. ${k.note}`));
    ol.replaceChildren(...list.map((r, i) => { const li = el('li', { 'data-id': r.id, class: r.away ? 'away' : '' }); li.append(
      el('button', { class: 'grip', 'aria-label': `Move ${r.name}. Drag, or use the up and down keys.`, onpointerdown: (e: PointerEvent) => grab(e, li), onkeydown: (e: KeyboardEvent) => { const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (d) { e.preventDefault(); move(r.id, i + d); (([...ol.children].find((x) => (x as HTMLElement).dataset.id === r.id) as HTMLElement)?.querySelector('.grip') as HTMLElement)?.focus(); } } }, el('i', {}), el('i', {}), el('i', {})),
      el('input', { type: 'number', inputmode: 'numeric', min: 1, max: list.length, value: i + 1, 'aria-label': `Place of ${r.name}`, onchange: (e: any) => { const n = Math.round(Number(e.target.value)); if (n >= 1) move(r.id, n - 1); else paint(); } }), el('span', { class: 'pic' }, r.pic()), el('span', { class: 'name' }, r.name, r.away && el('small', {}, 'Hidden from players')),
      el('span', { class: 'acts' }, el('button', { class: 'btn', disabled: !i, 'data-do': 'top', onclick: () => move(r.id, 0, 'top') }, 'First'), el('button', { class: 'btn sq', disabled: !i, 'data-do': 'up', 'aria-label': `Move ${r.name} up`, onclick: () => move(r.id, i - 1, 'up') }, '↑'), el('button', { class: 'btn sq', disabled: i === list.length - 1, 'data-do': 'down', 'aria-label': `Move ${r.name} down`, onclick: () => move(r.id, i + 1, 'down') }, '↓'))); return li; }));
  };
  undo.onclick = () => { draft = structuredClone(saved); mark(); paint(); };
  save.onclick = async () => { save.disabled = undo.disabled = true; msg.textContent = 'Saving'; try { const now: Orders = { ...((await api('GET', 'settings')).settings.order ?? {}) }; for (const k of edited()) { if (draft[k.kind]) now[k.kind] = draft[k.kind]; else delete now[k.kind]; } saved = (await api('PUT', 'settings', { settings: { order: now } })).settings.order ?? {}; draft = structuredClone(saved); mark(); paint(); msg.textContent = 'Saved. Players see it within half a minute, the next time they open the game.'; } catch (e) { mark(); msg.textContent = say(e); } };
  root.append(tabs, head, ol, el('div', { class: 'save' }, msg, undo, save)); paint(); return root;
}
