import { whereIs } from './city/names';
import './core/compat';
import { DRESS_KEYS } from '../shared/dresses';
import type { RoomView } from '../shared/protocol';
import { DEFAULTS, ROAD_IDS, cleanRoad, cleanSettings, openRoad, openRoads, type RoadId, type Settings } from '../shared/settings';
import type { GameMode } from './api';
import { Sound } from './core/audio';
import { Engine } from './core/engine';
import { Input } from './core/input';
import type { Gfx } from './core/quality';
import { SEASONS, type Season } from './core/weather';
import type { CityMode, CityOut } from './city/mode';
import { REVIVES } from './city/sim';
import { Police } from './city/police';
import { ParkMode } from './park/mode';
import { RaceMode } from './race/mode';
import { RoomClient, type RoomEvent } from './race/net';
import { curvature } from './race/track';
import { backToStarter } from '../shared/riders';
import { CHARS, isRider, mergeOutfits, playable, rivals, roster, setCast, setDresses, starter, wear, type Outfit } from './skater/wardrobe';
import { mySite, setOrder } from './order';
import { isRoad } from './race/roads';
import { pack } from './core/pack';
import { postRun, sendHeld } from './board';
import { stats } from './stats';
import { PLACE_COINS, coins, earn, keepWorn, parkCoins, setPrices, spend } from './shop';
import { closet } from './ui/closet';
import { Lobby, finish, joinPanel, quickFit } from './ui/screens';
import { photo } from './ui/photo';
import { UI, clock } from './ui/ui';
import { Player } from './core/music';
import { playlist } from '../shared/music';

const snd = new Sound(), music = new Player(), input = new Input(), canvas = document.getElementById('c') as HTMLCanvasElement, store = localStorage;
let parkFit = '', engine: Engine, race: RaceMode | undefined, park: ParkMode | undefined, city: CityMode | undefined, playing: GameMode | null = null, tryOn: Outfit['rider'] | undefined, timed = true, busy = false, site: Settings = DEFAULTS;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const myFit = (): Outfit => { const who = playable(store.getItem('ember.rider')); return wear(who, store.getItem(`ember.fit.${who}`)); };
const keepFit = (o: Outfit) => { store.setItem('ember.rider', o.rider); store.setItem(`ember.fit.${o.rider}`, o.id); ui.set.fit = o; };
const ui = new UI({
  play: (m, t) => void play(m, t), road: (r) => { store.setItem('ember.road', r); ui.set.road = r; void play('race', true); }, friends: () => friends(), dress: () => void dress(), season: (x) => void season(x), quality: (t) => void quality(t), mute: () => { const m = snd.toggle(); music.mute(m); return m; }, click: () => { snd.start(); snd.knock(); },
  resume: () => pause(false), restart: () => restart(), menu: () => void toMenu(), pause: () => pause(true), skip: () => city?.skip(), photo: () => shoot(),
  songs: (open) => { if (open) { if (!playing || busy) return; if (!race?.online) { if (engine.paused || (city && city.phase !== 'play')) return; engine.paused = true; snd.quiet(); snd.suspend(); } ui.songs(); } else if (playing && !race?.online) { input.clear(); engine.paused = false; snd.resume(); } },
}, { fit: myFit(), gfx: 'auto', muted: snd.muted, season: 'clear', road: isRoad(store.getItem('ember.road')) ? (store.getItem('ember.road') as RoadId) : 'coast', difficulty: Number(store.getItem('ember.diff') ?? 1) }, input, music);
music.muted = snd.muted; music.onSong = (s) => ui.nowPlaying(s); for (const e of ['pointerup', 'keydown'] as const) addEventListener(e, () => music.start(), { passive: true });

// ---- loading
const steps = 6; let at = 0; const tick = async (t: string) => { ui.loading(true, ++at / steps, t); await new Promise((r) => setTimeout(r, 30)); }, warm = (k: number) => ui.loading(true, (5 + k) / steps, 'Warming the bearings');
const solo = () => [ui.set.fit, ...rivals(ui.set.fit, 3, (r) => store.getItem(`ember.fit.${r}`))], nameOf = (o: Outfit) => CHARS.find((c) => c.id === o.rider)!.name;
interface Grid { crew: Outfit[]; names: string[]; slots: number[]; season: Season; road: RoadId; tune: Settings['race'] }
async function load(kind: GameMode, net?: Grid) {
  busy = true; at = 0; ui.loading(true, 0, 'Waxing up'); engine.paused = false; engine.clear(); race = park = city = undefined;
  try {
    if (kind === 'race') { const crew = net?.crew ?? solo(), names = crew.map(nameOf); race = await RaceMode.load(engine.r, engine.assets, engine.q, snd, crew, net?.names ?? names.map((n, i) => { const k = names.slice(0, i).filter((x) => x === n).length; return k ? `${n} ${k + 1}` : n; }), net ? 0 : ui.set.difficulty, net?.tune ?? site.race, net && room ? { room, slots: net.slots } : undefined, net?.season ?? ui.set.season, net?.road ?? ui.set.road, tick); race.onEvent = onRace; await tick('Warming the bearings'); await engine.use(race, warm); }
    else if (kind === 'city') { const { CityMode } = await import('./city/mode'); city = await CityMode.load(engine.r, engine.assets, engine.q, snd, tick); city.onEvent = onCity; await tick('Warming the bearings'); await engine.use(city, warm); }
    else { park = await ParkMode.load(engine.r, engine.assets, engine.q, snd, ui.set.fit, timed, site.park.seconds, ui.set.season, mySite().id, tick); parkFit = ui.set.fit.id; park.onEvent = onPark; await tick('Warming the bearings'); await engine.use(park, warm); }
    ui.loading(false);
  } finally { busy = false; }
}
const guard = async (f: () => Promise<void>) => { try { await f(); } catch (e) { console.error(e); ui.fail('The level failed to load. Check your connection and reload the page.'); } };
/** The race world doubles as the menu backdrop. Rebuild it only if something visible changed. */
const backdrop = async () => { if (!race || race.online || race.season !== ui.set.season || race.road !== ui.set.road || race.crew[0].id !== ui.set.fit.id) await load('race'); else race.restart(ui.set.difficulty); race!.phase = 'attract'; };

/** The race can start once the rivals have arrived; one failed download gets a second full try. */
async function crewIn() { const r = race!; if (r.whole) return; busy = true; ui.loading(true, 0.8, 'Calling the crew'); try { await r.crewIn.catch(() => {}); } finally { busy = false; } if (!r.whole) await load('race'); if (!race!.whole) await race!.crewIn; ui.loading(false); }
// ---- solo play
let waited = false; // the wait for downloads is offered once per visit
const play = (m: GameMode, t: boolean): Promise<void> => guard(async () => {
  if (busy) return; if (!waited && pack.pending) { waited = true; ui.downloads(() => void play(m, t)); return; } snd.start(); timed = t;
  if (m === 'race') { if (!race || race.online || race.crew[0].id !== ui.set.fit.id || race.season !== ui.set.season || race.road !== ui.set.road) await load('race'); else race.restart(ui.set.difficulty); await crewIn(); } else if (m === 'city') { if (!city) await load('city'); else if (city.phase !== 'attract') city.restart(true); } else if (!park || park.timed !== t || park.season !== ui.set.season || park.site.id !== mySite().id || parkFit !== ui.set.fit.id) await load('park');
  const seen = store.getItem('ember.seen'); begin(m); if (!seen) { store.setItem('ember.seen', '1'); engine.paused = true; ui.how(() => { engine.paused = false; }); }
});
function begin(m: GameMode) { playing = m; pack.busy(true); engine.paused = false; input.clear(); ui.closeOver(); ui.hud(m, timed); music.enter(); if (m === 'race') race!.start(); else if (m === 'city') city!.start(quick); else park!.start(); quick = false; canvas.focus(); void wake();
  stats.run(m === 'race' ? { mode: 'race', place: race!.road, season: race!.season, rider: race!.crew[0].rider, online: !!race!.online } : m === 'park' ? { mode: timed ? 'park' : 'free', place: park!.site.id, season: park!.season, rider: ui.set.fit.rider, online: false } : { mode: 'city', place: '', season: '', rider: '', online: false }); }
/** Points so far, for a run that is left before its end. */
const points = () => (playing === 'park' ? park?.player.score : playing === 'city' ? city?.sim.score : 0) ?? 0;
let lock: any; async function wake() { try { lock = await (navigator as any).wakeLock?.request('screen'); } catch { /* optional */ } }
function restart() { if (busy || !playing || race?.online) return; stats.quit(points()); if (playing === 'race') race!.restart(ui.set.difficulty); if (playing === 'city') { city!.restart(true); quick = true; } begin(playing); }
function pause(on: boolean) {
  if (!playing || busy) return; if (race?.online) { if (on) ui.netMenu(() => void leave()); else ui.closeOver(); return; } if (on && (engine.paused || race?.phase === 'done' || park?.phase === 'done' || (city && city.phase !== 'play'))) return;
  engine.paused = on; if (on) { snd.quiet(); snd.suspend(); ui.pause(); } else { input.clear(); snd.resume(); ui.closeOver(); }
}
const stop = () => { stats.quit(points()); playing = null; music.leave(); snd.live = false; snd.hush(); pack.busy(false); snd.resume(); snd.quiet(); lock?.release?.(); engine.paused = false; ui.film(false); ui.closeOver(); ui.hud(null); };
const toMenu = () => guard(async () => { if (busy) return; stop(); if (park) park.phase = 'attract'; else if (city) city.restart(true); else await backdrop(); ui.menu(); });
const season = (x: Season) => guard(async () => { if (busy) return; store.setItem('ember.season', x); await load('race'); ui.menu(); });
const quality = (t: Gfx) => guard(async () => { const was = playing; engine.setGfx(t); ui.set.gfx = t; if (room) return; await load(was ?? (park ? 'park' : city ? 'city' : 'race')); if (was) begin(was); else ui.menu(); });
const dress = () => guard(async () => {
  if (busy) return; if (!race || race.online) await load('race'); const r = race!; r.restart(ui.set.difficulty); r.phase = 'dress'; r.spin = 0.45; r.low = r.near = false;
  const was = ui.set.fit, wearOut = (o: Outfit) => { keepFit(o); r.names[0] = nameOf(o); r.phase = 'attract'; r.settle(); ui.menu(); };
  ui.show(closet(was, { pick: (o) => void r.dress(o).catch(() => {}), spin: (d) => { r.spin += d; }, click: () => { snd.start(); snd.knock(); }, bought: () => snd.good(), view: (t) => { r.low = t === 'board'; r.near = t === 'hat'; r.spin = t === 'board' ? -0.12 : 0.45; }, done: (o) => void r.dress(o).catch(() => {}).then(() => wearOut(o)), back: () => void r.dress(was).catch(() => {}).then(() => wearOut(was)) }));
});

// ---- online rooms
let room: RoomClient | undefined, lobby: Lobby | undefined, round = 0, shown = false;
const link = (code: string) => `${location.origin}/?room=${code}`, urlFor = (code?: string) => history.replaceState(null, '', code ? `/?room=${code}` : '/');
function friends() { const p = joinPanel(async () => { p.say('Making a room'); try { enter(await RoomClient.create(ui.set.season, ui.set.road)); } catch (e) { p.say((e as Error).message); } }, async (code) => { p.say('Looking for the room'); try { const r = await fetch(`/api/rooms/${code}`, { signal: AbortSignal.timeout(9000) }); if (!r.ok) { p.say((await r.json()).error); return; } enter(code); } catch { p.say("Can't reach the server. Check your connection."); } }, () => ui.closeOver()); ui.over(p.e); }
function connect(code: string) { room?.close(); round = 0; const f = ui.set.fit; room = new RoomClient(code, { name: store.getItem('ember.name') ?? '', rider: f.rider, outfit: f.id }); room.listen = onRoom; urlFor(code); }
function enter(code: string) { snd.start(); ui.closeOver(); connect(code); openLobby(); }
function openLobby() {
  if (!room) return; const c = room; lobby = new Lobby(c.code, link(c.code), SEASONS.map((s) => s.id).filter((s) => site.seasons[s]), {
    name: (n) => { const k = n.trim().slice(0, 16); if (!k) return; store.setItem('ember.name', k); c.update({ name: k }); }, ready: (v) => c.send({ t: 'me', ready: v }), season: (v) => c.send({ t: 'season', v }), road: (v) => c.send({ t: 'road', v }), start: () => c.send({ t: 'start' }), kick: (slot) => c.send({ t: 'kick', slot }), leave: () => void leave(), copied: () => { snd.start(); snd.coin(); },
    fit: () => ui.over(quickFit(ui.set.fit.rider, ui.set.fit.id, (r, o) => { keepFit(o); c.update({ rider: r, outfit: o.id }); }, () => ui.closeOver())),
  }, openRoads(site)); ui.show(lobby.root); if (c.room) lobby.update(c.room, c.you, c.up);
}
const leave = () => guard(async () => { room?.close(); room = undefined; lobby = undefined; urlFor(); if (busy) return; stop(); await backdrop(); ui.menu(); });
function onRoom(e: RoomEvent) {
  const c = room; if (!c) return;
  if (e.t === 'link') { if (c.room) lobby?.update(c.room, c.you, e.up); if (playing) ui.status(e.up ? '' : 'Connection lost. Reconnecting.'); return; }
  if (e.t === 'err') { if (!e.fatal) { if (lobby && !playing) ui.ask('Not yet', e.m, 'OK', () => {}); return; } room = undefined; lobby = undefined; urlFor(); void guard(async () => { while (busy) await new Promise((r) => setTimeout(r, 200)); stop(); await backdrop(); ui.menu(); ui.ask('Left the room', e.m, 'OK', () => {}); }); return; }
  if (e.t === 'go') { race?.go(e.at); ui.status(''); return; }
  const r = e.room, me = r.members.find((m) => m.slot === e.you); lobby?.update(r, e.you, c.up);
  if (r.phase === 'loading' && r.round !== round && me && !me.out) { round = r.round; void startRound(r); return; }
  if (playing === 'race' && race?.online) {
    if (r.phase === 'loading') waiting(r); else if (r.phase === 'results' || (shown && r.phase === 'racing')) results(r); else if (r.phase === 'lobby') void toLobby();
  }
}
const waiting = (r: RoomView) => { const l = r.members.filter((m) => !m.out && !m.loaded).map((m) => m.name); ui.status(l.length ? `Waiting for ${l.join(', ')}` : ''); };
const results = (r: RoomView) => { shown = true; ui.hud(null); ui.over(finish(r, room!.you, () => room?.send({ t: 'again' }), () => void leave(), () => race?.nextMove(), ui.photoButton())); };
const toLobby = () => guard(async () => { if (busy) return; stop(); if (race) { race.restart(0); race.phase = 'attract'; } openLobby(); });
const startRound = (r: RoomView) => guard(async () => {
  const c = room; if (!c) return; while (busy) await new Promise((k) => setTimeout(k, 150)); shown = false; const list = r.members.filter((m) => !m.out).sort((a, b) => (a.slot === c.you ? -1 : b.slot === c.you ? 1 : a.slot - b.slot)), grid: Grid = { crew: list.map((m) => wear(isRider(m.rider) ? m.rider : 'kai', m.outfit)), names: list.map((m) => m.name), slots: list.map((m) => m.slot), season: r.season, road: cleanRoad(r.road), tune: r.tune }; c.tracks.clear(); ui.closeOver();
  const same = race?.season === grid.season && race.road === grid.road && race.crew.length === grid.crew.length && race.crew.every((o, i) => o.id === grid.crew[i].id) && race.sameTune(grid.tune); if (same) race!.rejoin({ room: c, slots: grid.slots }, grid.names); else await load('race', grid);
  if (room !== c) return; const me = c.room?.members.find((m) => m.slot === c.you); if (!me || me.out || c.room!.round !== r.round) { await toLobby(); ui.ask('Race started without you', 'Loading took too long this time. You are in for the next one.', 'OK', () => {}); return; }
  ui.show(); lobby = undefined; begin('race'); c.send({ t: 'loaded', round: r.round }); if (c.room) waiting(c.room);
});

// ---- events
const bailText: Record<string, string> = { traffic: 'Hit traffic', barrier: 'Clipped the barrier', tree: 'Hugged a tree', 'sketchy landing': 'Sketchy landing', wall: 'Into the wall', 'hung up': 'Hung up', 'too high': 'Too much drop', 'over-rotated': 'Over-rotated', 'missed the catch': 'Missed the catch' }, places = ['', 'First place', 'Second place', 'Third place', 'Fourth place'], n0 = (n: number) => n.toLocaleString('en-US');
let bonus = 0; const onRace: NonNullable<RaceMode['onEvent']> = (e) => {
  if (playing !== 'race' || !race) return; const net = race.online;
  if (e.t === 'coin') earn(1); if (e.t === 'finish' && e.id === 0) earn((bonus = PLACE_COINS[race.sim.place(0)] ?? 0));
  if (e.t === 'count') ui.count(e.n > 0 ? String(e.n) : 'Go'); else if (e.t === 'near' || e.t === 'trick' || e.t === 'slide') ui.toast(e.text, `+${e.pts}`);
  else if (e.t === 'pass') ui.toast(`Past ${race.sim.sk[e.who].name}`, `+${e.pts}`); else if (e.t === 'bail') ui.toast(bailText[e.by] ?? 'Slam', '', true);
  else if (e.t === 'finish' && e.id === 0) { if (net) { net.room.send({ t: 'fin', round, time: Math.round(race.sim.player.finish * 1000), coins: race.sim.player.coins }); ui.toast('Finished'); } else ui.toast(e.place === 1 ? 'You won' : places[e.place] ?? 'Finished'); }
  else if (e.t === 'done') { snd.quiet(); pack.busy(!!net); if (net) { const q = race.sim.result(); stats.done(q.score, !!race.sim.player.finish); if (site.leaderboard && race.sim.player.finish && q.score > 0) void postRun({ mode: 'race', score: q.score, rider: race.crew[0].rider, time_ms: Math.round(q.time * 1000), coins: q.coins }).catch(() => {}); if (net.room.room) results(net.room.room); return; } const r = race.sim.result(); stats.done(r.score); ui.hud(null); ui.results('race', places[r.place], [['Time', clock(r.time)], ['Coins', `${r.coins} × ${race.sim.tune.coinValue}`], ['Style', n0(r.style)], ['Position bonus', n0(r.bonus)], ['Time bonus', n0(r.timeBonus)], ['Coins earned', `+${r.coins + bonus} (you have ${n0(coins())})`]], r.score, { time_ms: Math.round(r.time * 1000), coins: r.coins }, () => race?.nextMove()); }
};
const onPark: NonNullable<ParkMode['onEvent']> = (e) => {
  if (playing !== 'park') return; if (e.t === 'trick') ui.toast(e.name, `+${e.pts}`); else if (e.t === 'save') ui.toast('Saved it'); else if (e.t === 'bail') ui.toast(bailText[e.by] ?? 'Slam', '', true); else if (e.t === 'combo' && e.mult > 1) ui.toast(n0(e.pts), `${e.mult} trick combo`);
  else if (e.t === 'done') { stats.done(park!.player.score); setTimeout(() => { if (playing !== 'park') return; const p = park!.player; snd.quiet(); pack.busy(false); ui.hud(null); const pay = parkCoins(p.score); earn(pay); ui.results('park', 'Time up', [['Stadium', park!.site.name], ['Best combo', n0(p.best)], ['Coins earned', `+${pay} (you have ${n0(coins())})`]], p.score, {}, () => park?.nextMove()); }, 3600); }
};
/** A run in the open city. Coins are paid out as they are picked up, so a revive can use them. */
let quick = false; const hourOf = (t: number) => { const m = Math.round(((16.5 * 60 + (t / 620) * 24 * 60) % (24 * 60)) / 5) * 5; return `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`; };
const onCity = (e: CityOut) => {
  if (playing !== 'city' || !city) return; const c = city, s = c.sim;
  if (e.t === 'film') { ui.film(e.on); if (e.on) ui.hud(null); } else if (e.t === 'caption') ui.caption(e.who, e.text); else if (e.t === 'fade') ui.fade(e.k); else if (e.t === 'play') { ui.closeOver(); ui.hud('city'); input.clear(); } else if (e.t === 'coin') earn(1);
  else if (e.t === 'trick') ui.toast(e.name, `+${e.pts}`); else if (e.t === 'near') ui.toast('Close call', `+${e.pts}`); else if (e.t === 'plan') { const s0 = Police.street(s.p), w = s0.axis === 'z' ? (s0.dir > 0 ? 0 : 2) : s0.dir > 0 ? 1 : 3, names = e.plan.open.map((k) => ['straight on', 'left', 'back', 'right'][(k - w + 4) % 4]); ui.toast('Roadblock ahead', `Open: ${names.join(' or ')}`); } else if (e.t === 'cutoff') { const a = Math.atan2(Math.sin(e.from - s.p.yaw), Math.cos(e.from - s.p.yaw)); ui.toast('Police', Math.abs(a) < 0.6 ? 'coming head-on' : Math.abs(a) > 2.5 ? 'closing from behind' : `coming from the ${a > 0 ? 'left' : 'right'}`); } else if (e.t === 'crash') ui.toast({ car: 'Hit a car', wall: 'Into the wall', post: 'Wrapped a post', police: 'Ran into the police', caught: 'They caught up' }[e.by], '', true);
  else if (e.t === 'down' && e.price !== null) { ui.hud(null); const price = e.price; ui.fallen(price, coins(), REVIVES.length - s.revived, () => { if (!spend(price)) return; ui.closeOver(); if (c.revive()) { ui.hud('city'); input.clear(); } else earn(price); }, () => { ui.closeOver(); void c.giveUp(); }); }
  else if (e.t === 'done') { stats.done(s.score); snd.quiet(); pack.busy(false); ui.results('city', 'Busted', [['Distance', `${n0(Math.round(s.dist))} m`], ['Tricks and close calls', n0(Math.round(s.style))], ['Coins picked up', `+${s.coins} (you have ${n0(coins())})`], ['Revives used', `${s.revived} of ${REVIVES.length}`]], s.score, {}); }
};
/** The photo at the end of any mode. */
function shoot() { const m = playing, r = race?.sim, c = city; if (!m) return; const title = m === 'race' ? 'Street race' : m === 'park' ? park!.site.name : 'Neon Run', line = m === 'race' ? (r!.player.finish ? `${places[r!.place(0)] ?? 'Finished'} in ${clock(r!.player.finish)}` : 'Finished') : m === 'park' ? `${n0(park!.player.score)} points` : `${n0(c!.sim.score)} points, ${n0(Math.round(c!.sim.dist))} m`; const space = (k: number) => { if (c) c.side = k; if (race) race.room = k; if (park) park.room = k; }; photo(document.getElementById('ui')!, { title, line, click: () => { snd.start(); snd.knock(); }, close: () => space(1), stage: (on) => { ui.tuck(!on); space(on ? 1 : 0); }, shot: (cut) => engine.photo(cut) }); }
let hudT = 0;
function frame(dt: number) {
  input.update(); snd.live = !!playing; snd.under = music.playing; music.duck(playing === 'city' && city && city.phase !== 'play' ? (city.phase === 'film' || city.phase === 'arrest' ? 0.45 : 0.75) : 1); const m = engine.mode; if (!m || busy) return; if (dt > 0) m.update(dt, input); if (calm.matches) m.blur = 0; if ((hudT -= dt) > 0) return; hudT = 0.05; // twenty readouts a second are plenty, and page layout is not free on slow phones
 
  if (playing === 'race' && race) { const s = race.sim, p = s.player, o = s.sk.slice(1).sort((a, b) => a.s - b.s), ahead = o.find((k) => k.s > p.s), behind = o.filter((k) => k.s <= p.s).pop(), g = ahead ? `${ahead.name} ${Math.round(ahead.s - p.s)} m ahead` : behind ? `${behind.name} ${Math.round(p.s - behind.s)} m behind` : ''; ui.race({ place: race.place, n: s.sk.length, bend: p.v > 13 && Math.abs(curvature(p.s + p.v * 0.9)) > 0.0052, time: p.finish || s.time, v: p.v, coins: p.coins, style: p.style, gap: s.started ? g : '', s: s.sk.map((k) => k.s) }); }
  else if (playing === 'city' && city) { const s = city.sim, p = s.p; if (city.phase === 'play') ui.city({ score: s.score, dist: s.dist, v: p.v, coins: s.coins, clock: hourOf(city.hour), sky: `${whereIs(p.x, p.z, p.yaw)} · ${city.sky.now.name}`, lives: REVIVES.length - s.revived }); if (city.phase === 'play') ui.drawMap(s, performance.now() / 1000); }
  else if (playing === 'park' && park) { const p = park.player; ui.park({ score: p.score, time: park.time, v: p.speed, combo: p.combo, pts: p.comboPts }); }
}
input.onPause = () => pause(!engine.paused || !playing); input.onRestart = () => { if (playing && !engine.paused) restart(); };
document.addEventListener('visibilitychange', () => { music.sleep(document.hidden); if (document.hidden) { if (playing && !race?.online) pause(true); else if (!playing) snd.suspend(); } else if (!playing) snd.resume(); });
addEventListener('pagehide', () => { if (room && !playing) room.send({ t: 'bye' }); });

stats.start(() => !!playing && !busy && !engine.paused);
void guard(async () => {
  try { engine = new Engine(canvas); } catch { ui.fail('This game needs WebGL 2. Turn on hardware acceleration or try another browser.'); return; }
  ui.loading(true, 0, 'Waxing up'); const cfg = fetch('/api/config', { signal: AbortSignal.timeout(4000) }).then((r) => r.json()).catch(() => null), [conf] = await Promise.all([cfg, document.fonts.load('900 40px "Big Shoulders Display Variable"').catch(() => {})]);
  let known = conf; try { if (conf) store.setItem('ember.site.last', JSON.stringify(conf)); else known = JSON.parse(store.getItem('ember.site.last') ?? 'null'); } catch { /* full or damaged storage */ } // a slow connection keeps the settings of the last visit
  if (known) { site = cleanSettings(known.settings); mergeOutfits(known.outfits ?? []); setPrices(site.prices, site.sale, site.defaultRider); setCast(site); setDresses(site.dresses); setOrder(site.order); } music.use(site.music.on, playlist(site.music)); if (import.meta.env.DEV && new URLSearchParams(location.search).has('city')) site = { ...site, city: true }; /* try the open city locally without the admin switch */
  // a signed-in admin may ride roads, characters and clothes that are not published yet: /?try=snow, /?try=leo. Everyone else gets 401 here and sees the ordinary game.
  const want = new URLSearchParams(location.search).get('try'); if (want !== null) { const ok = import.meta.env.DEV || (await fetch('/api/admin/settings', { signal: AbortSignal.timeout(8000) }).then((r) => r.ok).catch(() => false)); if (ok) { site = { ...site, roads: Object.fromEntries(ROAD_IDS.map((r) => [r, true])) as Settings['roads'] }; if (isRoad(want)) ui.set.road = want; if (isRider(want)) { site = { ...site, defaultRider: want, riders: Object.fromEntries(CHARS.map((c) => [c.id, true])) as Settings['riders'] }; tryOn = want; } else site = { ...site, riders: Object.fromEntries(CHARS.map((c) => [c.id, true])) as Settings['riders'] }; setCast(site); setDresses(DRESS_KEYS); ui.draft = true; } }
  if (!isRoad(store.getItem('ember.road')) && !isRoad(want)) ui.set.road = openRoads(site)[0]; // somebody who never picked a road meets the first one on the admin's list
  ui.set.road = openRoad(site, ui.set.road); ui.site = site; if (site.maintenance) { ui.closed(site.maintenanceText); return; }
  if (!tryOn && backToStarter(site, store.getItem('ember.starter'))) { store.setItem('ember.starter', String(site.starterRound)); store.removeItem('ember.rider'); } // the admin sent everybody back to the starter; clothes, coins and purchases stay
  const s = store.getItem('ember.season') as Season | null; ui.set.season = s && site.seasons[s] ? s : site.defaultSeason; keepWorn(roster().flatMap((k) => { const id = store.getItem(`ember.fit.${k.id}`); return id ? [wear(k.id, id)] : []; })); ui.set.fit = tryOn ? wear(tryOn) : myFit(); if (!store.getItem('ember.gfx') && site.defaultGfx !== 'auto') engine.gfx = site.defaultGfx; ui.set.gfx = engine.gfx; engine.onFrame = frame; engine.onLost = () => { busy = true; ui.fail('This device ran out of graphics memory. Close other tabs or apps, then reload.'); };
  // an invite link joins the room straight away; the world loads behind it
  const code = new URLSearchParams(location.search).get('room')?.toUpperCase(); if (code && site.multiplayer && /^[A-Z0-9]{5}$/.test(code)) { connect(code); for (let i = 0; i < 30 && room && !room.room; i++) await new Promise((r) => setTimeout(r, 100)); const r = room?.room; if (r) ui.set.season = r.season;
  if (r?.road) ui.set.road = r.road; } 
  await load('race'); engine.start(); pack.start({ road: ui.set.road, season: ui.set.season, rider: ui.set.fit, city: site.city, roads: site.roads, riders: site.riders, dresses: site.dresses }); void sendHeld(); addEventListener('online', () => void sendHeld()); if (room) { if (!playing) openLobby(); } else if (!document.querySelector('.menu')) ui.menu();
  if (sessionStorage.getItem('ember.lowered')) { sessionStorage.removeItem('ember.lowered'); if (!room) ui.ask('Graphics lowered', 'Your device ran out of graphics memory at the last setting, so the game stepped down one level. You can change it in Settings.', 'OK', () => {}); }
});
(window as any).__ember = { get engine() { return engine; }, get race() { return race; }, get park() { return park; }, get city() { return city; }, get room() { return room; }, input };
