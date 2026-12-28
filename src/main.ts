import { Engine } from './core/engine';
import { Sound } from './core/audio';
import { Input } from './core/input';
import type { Tier } from './core/quality';
import { CHARS, type CharId } from './skater/rig';
import { RaceMode } from './race/mode';
import { curvature } from './race/track';
import { ParkMode } from './park/mode';
import type { GameMode } from './api';
import { SEASONS, type Season } from './core/weather';
import { UI, clock } from './ui/ui';

const snd = new Sound(), input = new Input(), canvas = document.getElementById('c') as HTMLCanvasElement;
let engine: Engine, race: RaceMode | undefined, park: ParkMode | undefined, playing: GameMode | null = null, timed = true, busy = false;
const saved = localStorage.getItem('ember.rider') as CharId | null, rider = CHARS.find((c) => c.id === saved)?.id ?? 'kai';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const ui = new UI({
  play: (m, t) => void play(m, t), rider: (c) => { localStorage.setItem('ember.rider', c); snd.start(); }, season: (x) => void season(x), quality: (t) => void quality(t), mute: () => snd.toggle(), click: () => { snd.start(); snd.knock(); },
  resume: () => pause(false), restart: () => restart(), menu: () => void toMenu(), pause: () => pause(true),
}, { rider, tier: 'high', muted: snd.muted, season: (SEASONS.find((x) => x.id === localStorage.getItem('ember.season'))?.id ?? 'clear') as Season, difficulty: Number(localStorage.getItem('ember.diff') ?? 1) }, input);

const line = () => [ui.set.rider, ...CHARS.map((c) => c.id).filter((c) => c !== ui.set.rider)].slice(0, 4);
const steps = 6; let at = 0; const tick = async (t: string) => { ui.loading(true, ++at / steps, t); await new Promise((r) => setTimeout(r, 30)); };

const warm = (k: number) => ui.loading(true, (5 + k) / steps, 'Warming the bearings');
async function load(kind: GameMode) {
  busy = true; at = 0; ui.loading(true, 0, 'Waxing up'); engine.paused = false; engine.clear(); race = park = undefined;
  try {
    if (kind === 'race') { race = await RaceMode.load(engine.r, engine.assets, engine.q, snd, line(), ui.set.difficulty, ui.set.season, tick); race.onEvent = onRace; await tick('Warming the bearings'); await engine.use(race, warm); }
    else { park = await ParkMode.load(engine.r, engine.assets, engine.q, snd, ui.set.rider, timed, ui.set.season, tick); park.onEvent = onPark; await tick('Warming the bearings'); await engine.use(park, warm); }
    ui.loading(false);
  } finally { busy = false; }
}
const guard = async (f: () => Promise<void>) => { try { await f(); } catch (e) { console.error(e); ui.fail('The level failed to load. Check your connection and reload the page.'); } };

const play = (m: GameMode, t: boolean) => guard(async () => {
  if (busy) return; snd.start(); timed = t;
  if (m === 'race') { if (!race || race.chars[0] !== ui.set.rider || race.season !== ui.set.season) await load('race'); else race.restart(ui.set.difficulty); } else if (!park || park.timed !== t || park.season !== ui.set.season) await load('park');
  const seen = localStorage.getItem('ember.seen'); begin(m); if (!seen) { localStorage.setItem('ember.seen', '1'); engine.paused = true; ui.how(() => { engine.paused = false; }); }
});
function begin(m: GameMode) { playing = m; engine.paused = false; input.clear(); ui.closeOver(); ui.hud(m, timed); if (m === 'race') race!.start(); else park!.start(); canvas.focus(); void wake(); }
let lock: any; async function wake() { try { lock = await (navigator as any).wakeLock?.request('screen'); } catch { /* optional */ } }
function restart() { if (busy || !playing) return; if (playing === 'race') race!.restart(ui.set.difficulty); begin(playing); }
function pause(on: boolean) { if (!playing || busy) return; if (on && (engine.paused || race?.phase === 'done' || park?.phase === 'done')) return; engine.paused = on; if (on) { snd.quiet(); snd.suspend(); ui.pause(); } else { input.clear(); snd.resume(); ui.closeOver(); } }
const toMenu = () => guard(async () => { if (busy) return; playing = null; snd.resume(); snd.quiet(); lock?.release?.(); engine.paused = false; ui.closeOver(); ui.hud(null); if (race) { race.restart(ui.set.difficulty); race.phase = 'attract'; } else if (park) { park.phase = 'attract'; } ui.menu(); });
const season = (x: Season) => guard(async () => { if (busy) return; localStorage.setItem('ember.season', x); await load('race'); ui.menu(); });
const quality = (t: Tier) => guard(async () => { const was = playing; engine.setTier(t); ui.set.tier = t; await load(was ?? (park ? 'park' : 'race')); if (was) begin(was); else ui.menu(); });

const onRace: NonNullable<RaceMode['onEvent']> = (e) => {
  if (playing !== 'race') return;
  if (e.t === 'count') ui.count(e.n > 0 ? String(e.n) : 'Go'); else if (e.t === 'near' || e.t === 'trick' || e.t === 'slide') ui.toast(e.text, `+${e.pts}`);
  else if (e.t === 'pass') ui.toast(`Past ${race!.sim.sk[e.who].name}`, `+${e.pts}`);
  else if (e.t === 'bail') ui.toast(e.by === 'traffic' ? 'Hit traffic' : e.by === 'barrier' ? 'Clipped the barrier' : e.by === 'tree' ? 'Hugged a tree' : e.by === 'sketchy landing' ? 'Sketchy landing' : 'Slam', '', true);
  else if (e.t === 'finish' && e.id === 0) ui.toast(['', 'You won', 'Second place', 'Third place', 'Fourth place'][e.place] ?? 'Finished');
  else if (e.t === 'done') { const r = race!.sim.result(); snd.quiet(); ui.hud(null); ui.results('race', ['', 'First place', 'Second place', 'Third place', 'Fourth place'][r.place], [['Time', clock(r.time)], ['Coins', `${r.coins} × 50`], ['Style', r.style.toLocaleString('en-US')], ['Position bonus', r.bonus.toLocaleString('en-US')], ['Time bonus', r.timeBonus.toLocaleString('en-US')]], r.score, { time_ms: Math.round(r.time * 1000), coins: r.coins }); }
};
const onPark: NonNullable<ParkMode['onEvent']> = (e) => {
  if (playing !== 'park') return;
  if (e.t === 'trick') ui.toast(e.name, `+${e.pts}`); else if (e.t === 'bail') ui.toast({ wall: 'Into the wall', 'hung up': 'Hung up', 'too high': 'Too much drop', 'over-rotated': 'Over-rotated', 'missed the catch': 'Missed the catch' }[e.by] ?? 'Slam', '', true);
  else if (e.t === 'combo' && e.mult > 1) ui.toast(`${e.pts.toLocaleString('en-US')}`, `${e.mult} trick combo`);
  else if (e.t === 'done') setTimeout(() => { if (playing !== 'park') return; const p = park!.player; snd.quiet(); ui.hud(null); ui.results('park', 'Time up', [['Best combo', p.best.toLocaleString('en-US')]], p.score, {}); }, 1800);
};

function frame(dt: number) {
  input.update(); const m = engine.mode; if (!m || busy) return; if (dt > 0) m.update(dt, input); if (calm.matches) m.blur = 0;
  if (playing === 'race' && race) { const s = race.sim, p = s.player, o = s.sk.slice(1).sort((a, b) => a.s - b.s), ahead = o.find((k) => k.s > p.s), behind = o.filter((k) => k.s <= p.s).pop(), g = ahead ? `${ahead.name} ${Math.round(ahead.s - p.s)} m ahead` : behind ? `${behind.name} ${Math.round(p.s - behind.s)} m behind` : ''; ui.race({ place: race.place, n: s.sk.length, bend: !!p && p.v > 13 && Math.abs(curvature(p.s + p.v * 0.9)) > 0.0052, time: p.finish || s.time, v: p.v, coins: p.coins, style: p.style, gap: s.started ? g : '', s: s.sk.map((k) => k.s) }); }
  else if (playing === 'park' && park) { const p = park.player; ui.park({ score: p.score, time: park.time, v: p.speed, combo: p.combo, pts: p.comboPts }); }
}
input.onPause = () => pause(!engine.paused || !playing); input.onRestart = () => { if (playing && !engine.paused) restart(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (playing) pause(true); else snd.suspend(); } else if (!playing) snd.resume(); });

void guard(async () => {
  try { engine = new Engine(canvas); } catch { ui.fail('This game needs WebGL 2. Turn on hardware acceleration or try another browser.'); return; }
  ui.set.tier = engine.q.tier; await document.fonts.load('900 40px "Big Shoulders Display Variable"').catch(() => {}); engine.onFrame = frame; await load('race'); engine.start(); ui.menu();
});
(window as any).__ember = { get engine() { return engine; }, get race() { return race; }, get park() { return park; }, input };
