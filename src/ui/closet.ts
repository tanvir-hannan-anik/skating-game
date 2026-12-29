import { buy, clothItem, coins, deckItem, fitItem, hairItem, has, riderItem, unpaid, type Item } from '../shop';
import { CHARS, dressUp, extrasOf, outfits, wear, type CharId, type Outfit } from '../skater/wardrobe';
import { CLOTHS, DECKS, FABRICS, HAIRS, readLook, type Extras, type Swatch } from '../skater/wardrobe-items';
import { deckThumb } from '../skater/deckart';
import { el } from './ui';

export const purse = () => el('span', { class: 'purse' }, el('i', { class: 'coin' }), coins().toLocaleString('en-US'));
const dots = (o: Outfit) => el('i', { class: 'fit' + (o.fabric ? ' live' : ''), style: `--a:${o.dots[0]};--b:${o.dots[1]}` });
const tag = (i: Item | null) => (!i || i.price <= 0 ? null : has(i) ? el('em', { class: 'got' }, 'Owned') : el('em', {}, !!i.was && el('s', { 'aria-label': `was ${i.was}` }, String(i.was)), el('i', { class: 'coin' }), String(i.price)));
export interface ClosetHooks { pick(o: Outfit): void; spin(d: number): void; done(o: Outfit): void; back(): void; click(): void; bought(): void; /** which part of the rider to show */ view(t: 'rider' | 'outfit' | 'board'): void }
type Tab = 'rider' | 'outfit' | 'board';
/** Full-screen wardrobe around the live rider: who you are, what you wear, what you ride. Anything can be tried on; only paid-for looks can be worn out. */
export function closet(current: Outfit, h: ClosetHooks) {
  let who = current.rider, base = readLook(current.id).id, x: Extras = { ...extrasOf(current) }, tab: Tab = 'rider'; const body = el('div', { class: 'stack' }), foot = el('div', { class: 'pay' }), money = el('div', {}), tabs = el('div', { class: 'seg tabs', role: 'tablist' });
  const look = () => dressUp(outfits(who).find((o) => o.id === base) ?? wear(who), x), put = () => { h.click(); h.pick(look()); draw(); };
  const colours = (label: string, list: Swatch[], key: 'hair' | 'top' | 'pants', item: (n: number) => Item) => el('div', {}, el('h3', {}, label, el('small', {}, list[x[key]].name)), el('div', { class: 'swatches', role: 'group', 'aria-label': label }, ...list.map((s, n) => el('button', { 'aria-pressed': n === x[key], 'aria-label': has(item(n)) ? s.name : `${s.name}, ${item(n).price} coins`, title: s.name, class: s.fx ? `live f${s.fx}` : '', style: s.hex ? `--c:${s.hex}` : undefined, onclick: () => { x = { ...x, [key]: n }; put(); } }, !s.hex && el('span', { class: 'none' }), !has(item(n)) && el('small', { class: item(n).was ? 'cut' : '' }, String(item(n).price))))));
  const card = (on: boolean, pic: Node, name: string, line: string, i: Item | null, go: () => void) => el('button', { class: 'fitcard', 'aria-pressed': on, onclick: go }, pic, el('span', {}, name, line && el('small', {}, line)), tag(i));
  const pages: Record<Tab, () => (Node | null)[]> = {
    rider: () => [el('div', { class: 'riderlist', role: 'group', 'aria-label': 'Rider' }, ...CHARS.map((c) => card(c.id === who, el('img', { src: `/assets/ui/face-${c.id}.webp`, alt: '', width: 52, height: 52 }), c.name, c.line, riderItem(c.id), () => { if (c.id === who) return; who = c.id; const o = wear(who, localStorage.getItem(`ember.fit.${who}`)); base = readLook(o.id).id; x = { ...extrasOf(o) }; put(); }))), colours('Hair', HAIRS, 'hair', hairItem)],
    outfit: () => [el('div', { class: 'fits', role: 'group', 'aria-label': 'Outfits' }, ...outfits(who).filter((o) => !o.fabric).map((o) => card(o.id === base, dots(o), o.name, '', fitItem(o), () => { base = o.id; put(); }))), colours('Top colour', CLOTHS, 'top', clothItem), colours('Trouser colour', CLOTHS, 'pants', clothItem),
      el('div', {}, el('h3', {}, 'Animated outfits', el('small', {}, 'One purchase fits every rider')), el('div', { class: 'fits', role: 'group', 'aria-label': 'Animated outfits' }, ...outfits(who).filter((o) => o.fabric).map((o) => card(o.id === base, dots(o), o.name, FABRICS.find((f) => f.id === o.fabric)?.line ?? '', fitItem(o), () => { base = o.id; x = { ...x, top: 0, pants: 0 }; put(); }))))],
    board: () => [el('div', { class: 'fits', role: 'group', 'aria-label': 'Boards' }, ...DECKS.map((d, n) => card(n === x.deck, el('img', { class: 'deckpic' + (d.glow ? ' live' : ''), src: deckThumb(n ? d : DECKS[1 + CHARS.find((c) => c.id === who)!.board]), alt: '', width: 30, height: 100 }), d.name, d.line ?? '', deckItem(n), () => { x = { ...x, deck: n }; put(); })))],
  };
  const draw = () => {
    const top = side.scrollTop, o = look(), due = unpaid(o, x), sum = due.reduce((a, i) => a + i.price, 0), short = sum - coins(); money.replaceChildren(purse());
    tabs.replaceChildren(...([['rider', 'Character'], ['outfit', 'Outfit'], ['board', 'Board']] as const).map(([k, n]) => el('button', { role: 'tab', 'aria-selected': k === tab, 'aria-pressed': k === tab, onclick: () => { h.click(); tab = k; h.view(k); draw(); side.scrollTop = 0; } }, n))); body.replaceChildren(...pages[tab]().filter((n): n is Node => !!n));
    foot.replaceChildren(due.length ? el('p', { class: 'dim', role: 'status' }, short > 0 ? `Trying on: ${due.map((i) => i.name).join(', ')}. ${short.toLocaleString('en-US')} more coins needed. Races and stadium runs pay coins.` : `Trying on: ${due.map((i) => i.name).join(', ')}`) : '', el('div', { class: 'row' }, due.length ? el('button', { class: 'btn hot', disabled: short > 0, onclick: () => { if (buy(due)) { h.bought(); draw(); } } }, `Buy for ${sum.toLocaleString('en-US')}`) : el('button', { class: 'btn hot', onclick: () => h.done(o) }, 'Wear this'), el('button', { class: 'btn', onclick: h.back }, due.length ? 'Leave without it' : 'Cancel')));
    side.scrollTop = top;
  };
  const side = el('div', { class: 'side' }, el('div', { class: 'closethead' }, el('h2', {}, 'Wardrobe'), money), tabs, body, foot), s = el('div', { class: 'screen dress closet' }, el('div', { class: 'turn', 'aria-hidden': 'true' }), side, el('p', { class: 'hint' }, 'Drag to turn')); draw();
  const t = s.querySelector('.turn') as HTMLElement; let px = 0, on = false; t.addEventListener('pointerdown', (e) => { on = true; px = e.clientX; t.setPointerCapture(e.pointerId); }); t.addEventListener('pointermove', (e) => { if (on) { h.spin((px - e.clientX) * 0.009); px = e.clientX; } }); for (const n of ['pointerup', 'pointercancel']) t.addEventListener(n, () => (on = false)); return s;
}
export const ownedOutfits = (r: CharId) => outfits(r).filter((o) => has(fitItem(o))), ownedRiders = () => CHARS.filter((c) => has(riderItem(c.id)));
