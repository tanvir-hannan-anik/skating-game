import { Engine } from './core/engine'; import { Sound } from './core/audio'; import { Input } from './core/input';
const P = new URLSearchParams(location.search), e = new Engine(document.getElementById('c') as HTMLCanvasElement), snd = new Sound(), inp = new Input(), w = window as any; if (P.get('t')) { e.setGfx(P.get('t') as any); e.clear(); } w.E = e;
const T0 = async (n: string) => { (w.log ??= []).push([n, Math.round(performance.now())]); };
const { wear } = await import('./skater/wardrobe'), W2 = (c: any) => wear(c, P.get('o'));
const go = async () => { const t0 = performance.now(); let m: any; const chars: any = [P.get('c') ?? 'mika', 'kai', 'yuki', 'toma'];
  if (P.get('m') === 'city') { const { CityMode } = await import('./city/mode'); m = await CityMode.load(e.r, e.assets, e.q, snd, T0); if (P.get('h')) m.hour = Number(P.get('h')); }
  else if (P.get('m') === 'park') { const { ParkMode } = await import('./park/mode'); m = await ParkMode.load(e.r, e.assets, e.q, snd, W2(P.get('c') ?? 'kai'), true, 120, (P.get('w') ?? 'clear') as any, (P.get('site') ?? 'golden') as any, T0); } else { const { RaceMode } = await import('./race/mode'); if (P.get('seed')) RaceMode.roll = Number(P.get('seed')); m = await RaceMode.load(e.r, e.assets, e.q, snd, chars.map(W2), chars, 1, { traffic: 12, rivalPace: 1, topSpeed: 1, coinValue: 50 }, undefined, (P.get('w') ?? 'clear') as any, (P.get('r') ?? 'coast') as any, T0); }
  w.M = m; w.I = inp; w.step = (sec: number, f?: (t: number) => void) => { for (let t = 0; t < sec; t += 1 / 60) { inp.update(); f?.(t); m.update(1 / 60, inp); (window as any).UT.value += 1 / 60; } }; w.UT = (await import('./core/assets')).U.time;
  await T0('compile'); await e.use(m); await T0('end'); w.shot = () => e.frame(0.0001); w.ready = Math.round(performance.now() - t0); };
go().catch((x) => { w.err = String(x?.stack ?? x); console.error(x); });
