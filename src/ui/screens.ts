import type { Member, RoomView } from '../../shared/protocol';
import { MAX_PLAYERS, MIN_PLAYERS } from '../../shared/protocol';
import { SEASONS, type Season } from '../core/weather';
import { CHARS, dressUp, extrasOf, isRider, wear, type CharId, type Outfit } from '../skater/wardrobe';
import { readLook } from '../skater/wardrobe-items';
import { ownedOutfits, ownedRiders } from './closet';
import type { RoadId } from '../../shared/settings';
import { ROADS } from '../race/roads';
import { clock, el, seg } from './ui';

const dots = (o: Outfit) => el('i', { class: 'fit', style: `--a:${o.dots[0]};--b:${o.dots[1]}` });
const tint = (r: string) => CHARS.find((c) => c.id === r)?.tint ?? '#fff';
export const isTyping = () => document.activeElement?.tagName === 'INPUT';

/** Two-dimensional outfit picker used inside a room, where the 3D scene belongs to everyone. */
export function quickFit(rider: CharId, id: string, pick: (r: CharId, o: Outfit) => void, close: () => void) {
  let who = rider, cur = wear(rider, id); const box = el('div', { class: 'stack' }); const draw = () => box.replaceChildren(el('div', { class: 'people' }, ...ownedRiders().map((c) => el('button', { class: 'chip', 'aria-pressed': c.id === who, style: `--c:${c.tint}`, onclick: () => { who = c.id; cur = wear(who, localStorage.getItem(`ember.fit.${who}`)); pick(who, cur); draw(); } }, el('i'), c.name))), el('div', { class: 'fits' }, ...ownedOutfits(who).map((o) => el('button', { class: 'fitcard', 'aria-pressed': o.id === readLook(cur.id).id, onclick: () => { cur = dressUp(o, extrasOf(cur)); pick(who, cur); draw(); } }, dots(o), el('span', {}, o.name))))); draw();
  return el('div', { class: 'screen over' }, el('div', { class: 'panel' }, el('h2', {}, 'Your rider'), box, el('button', { class: 'btn hot', style: 'margin-top:18px', 'data-first': true, onclick: close }, 'Done')));
}
export interface LobbyHooks { name(n: string): void; fit(): void; ready(v: boolean): void; season(s: Season): void; road(r: RoadId): void; start(): void; kick(slot: number): void; leave(): void; copied(): void }
/** Keeps its DOM between updates so typing a name or focusing a button survives other players' changes. */
export class Lobby {
  root: HTMLElement; private list = el('ol', { class: 'crew' }); private foot = el('div', { class: 'stack' }); private name: HTMLInputElement; private state = el('p', { class: 'dim', role: 'status' }); private key = '';
  constructor(code: string, link: string, seasons: Season[], private h: LobbyHooks) {
    const share = async () => { if (navigator.share && document.body.classList.contains('istouch')) { try { await navigator.share({ title: 'Emberline', text: 'Race me in Emberline', url: link }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } } try { await navigator.clipboard.writeText(link); } catch { url.select(); document.execCommand('copy'); } copy.textContent = 'Copied'; h.copied(); setTimeout(() => (copy.textContent = 'Copy invite'), 1800); };
    const url = el('input', { class: 'name', readonly: true, value: link, 'aria-label': 'Invite link', onfocus: (e: Event) => (e.target as HTMLInputElement).select() }), copy = el('button', { class: 'btn hot', onclick: share }, 'Copy invite'); this.seasons = seasons;
    this.name = el('input', { class: 'name', maxlength: 16, 'aria-label': 'Your name', placeholder: 'Your name', autocomplete: 'nickname', onchange: () => h.name(this.name.value), onkeydown: (e: KeyboardEvent) => e.key === 'Enter' && this.name.blur() });
    this.root = el('div', { class: 'screen lobby' }, el('div', { class: 'side' }, el('h2', {}, 'Room ', el('span', { class: 'code' }, code)), el('p', { class: 'dim' }, 'Anyone who opens this link lands in the room.'), el('div', { class: 'row invite' }, url, copy), this.list, el('div', { class: 'row' }, this.name, el('button', { class: 'btn', onclick: h.fit }, 'Change outfit')), this.foot, this.state));
  }
  private seasons: Season[];
  update(r: RoomView, you: number, up: boolean) {
    const me = r.members.find((m) => m.slot === you); if (me && document.activeElement !== this.name) this.name.value = me.name; const k = JSON.stringify([r, you, up]); if (k === this.key) return; this.key = k; const host = r.host === you, on = r.members.filter((m) => m.online), busy = r.phase !== 'lobby';
    const row = (m: Member) => el('li', { class: m.online ? '' : 'off' }, el('i', { class: 'fit', style: `--a:${isRider(m.rider) ? wear(m.rider, m.outfit).dots[0] : tint(m.rider)};--b:${isRider(m.rider) ? wear(m.rider, m.outfit).dots[1] : '#fff'}` }), el('span', { class: 'who' }, el('b', {}, m.name, m.slot === you ? ' (you)' : ''), el('small', {}, `${CHARS.find((c) => c.id === m.rider)?.name ?? ''}${m.wins ? `, ${m.wins} ${m.wins > 1 ? 'wins' : 'win'}` : ''}`)), el('span', { class: 'tag' + (m.ready || m.slot === r.host ? ' ok' : '') }, !m.online ? 'Reconnecting' : m.slot === r.host ? 'Host' : m.ready ? 'Ready' : 'Not ready'), host && m.slot !== you && !busy && el('button', { class: 'x', 'aria-label': `Remove ${m.name}`, onclick: () => this.h.kick(m.slot) }, '×'));
    this.list.replaceChildren(...r.members.map(row), ...Array.from({ length: MAX_PLAYERS - r.members.length }, () => el('li', { class: 'empty' }, el('i', { class: 'fit none' }), el('span', { class: 'who' }, 'Open spot'))));
    const waiting = on.filter((m) => !m.ready && m.slot !== r.host).length, few = on.length < MIN_PLAYERS;
    this.foot.replaceChildren(host ? el('div', { class: 'row' }, el('span', { class: 'dim' }, 'Road'), seg<RoadId>('Road', ROADS.map((x) => [x.id, x.name] as [RoadId, string]), r.road ?? 'hill', (x) => this.h.road(x))) : el('p', { class: 'dim' }, `Road: ${ROADS.find((x) => x.id === (r.road ?? 'hill'))?.name}`), host ? el('div', { class: 'row' }, el('span', { class: 'dim' }, 'Weather'), seg<Season>('Weather', SEASONS.filter((s) => this.seasons.includes(s.id)).map((s) => [s.id, s.name] as [Season, string]), r.season, (s) => this.h.season(s))) : el('p', { class: 'dim' }, `Weather: ${SEASONS.find((s) => s.id === r.season)?.name}`), el('div', { class: 'row' }, host ? el('button', { class: 'btn hot', disabled: few || busy, onclick: this.h.start }, 'Start race') : el('button', { class: me?.ready ? 'btn' : 'btn hot', disabled: busy, onclick: () => this.h.ready(!me?.ready) }, me?.ready ? 'Not ready' : "I'm ready"), el('button', { class: 'btn', onclick: this.h.leave }, 'Leave')));
    this.state.textContent = !up ? 'Connection lost. Reconnecting.' : busy ? 'A race is running. You join the next one.' : few ? 'Waiting for one more rider.' : host ? (waiting ? `${waiting} ${waiting > 1 ? 'riders are' : 'rider is'} not ready yet. You can start anyway.` : 'Everyone is ready.') : 'The host starts the race.';
  }
}
export function finish(r: RoomView, you: number, back: () => void, leave: () => void, dance: () => void, photo?: HTMLElement) {
  const live = r.members.filter((m) => !m.out || m.time !== null).sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9)), done = r.phase === 'results' || r.phase === 'lobby', me = live.findIndex((m) => m.slot === you), first = live[0]?.time ?? 0;
  return el('div', { class: 'screen over finale' }, el('div', { class: 'panel' }, el('h2', {}, done ? (me === 0 && live[0].time !== null ? 'You won' : live[0]?.time != null ? `${live[0].name} wins` : 'Race over') : 'Finished'), el('ol', { class: 'lb' }, ...live.map((m, i) => el('li', { class: m.slot === you ? 'me' : '' }, el('b', {}, m.time === null ? '' : String(i + 1)), el('span', {}, m.name), el('span', {}, m.time === null ? (done ? 'Did not finish' : 'Still racing') : i ? `+${((m.time - first) / 1000).toFixed(1)} s` : clock(m.time / 1000))))), !done && el('p', { class: 'dim', style: 'margin-top:10px' }, 'Waiting for the others to come in.'), el('div', { class: 'row', style: 'margin-top:18px' }, done && el('button', { class: 'btn hot', 'data-first': true, onclick: back }, 'Back to the room'), el('button', { class: 'btn', onclick: dance }, 'Change dance'), done && photo, el('button', { class: 'btn', onclick: leave }, 'Leave'))));
}
export function joinPanel(create: () => void, join: (code: string) => void, close: () => void) {
  const inp = el('input', { class: 'name code', maxlength: 5, placeholder: 'CODE', 'aria-label': 'Room code', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', oninput: () => (inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '')) }), msg = el('p', { class: 'dim', role: 'status', style: 'min-height:1.4em' });
  const e = el('div', { class: 'screen over' }, el('div', { class: 'panel' }, el('h2', {}, 'Race friends'), el('p', { class: 'dim', style: 'margin-bottom:14px' }, 'Two to four riders. Make a room and send the link, or type the code you were given.'), el('div', { class: 'stack' }, el('button', { class: 'btn hot', 'data-first': true, onclick: create }, 'Make a room'), el('form', { class: 'row', style: 'flex-wrap:nowrap', onsubmit: (x: Event) => { x.preventDefault(); if (inp.value.length !== 5) { msg.textContent = 'Codes have five characters.'; return; } join(inp.value); } }, inp, el('button', { class: 'btn', type: 'submit' }, 'Join')), msg, el('button', { class: 'btn', onclick: close }, 'Back')))); return { e, say: (t: string) => (msg.textContent = t) };
}
