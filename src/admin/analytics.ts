import type { Records } from '../../worker/records';
import { ROADS } from '../race/roads';
import { SEASONS } from '../core/weather-names';
import { CHARS } from '../skater/wardrobe';
type El = (t: any, a?: Record<string, any>, ...k: (Node | string | false | null | undefined)[]) => any;
type Live = ReturnType<Records['live']>; type Report = ReturnType<Records['report']>; type Player = NonNullable<ReturnType<Records['player']>>;
const n0 = (n: number) => Math.round(n).toLocaleString('en-US'), pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : ''), ZONE = 'Asia/Dhaka';
const span = (s: number) => (s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`), ago = (ms: number) => (ms < 60_000 ? 'just now' : `${span(ms / 1000)} ago`);
const when = (t: number) => new Date(t).toLocaleString('en-GB', { timeZone: ZONE, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }), hour = (h: number) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
let lands: Intl.DisplayNames | undefined; try { lands = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { /* old browser */ }
const land = (c: string) => { try { return !c || c === 'XX' || c === 'T1' ? 'Unknown' : lands?.of(c) ?? c; } catch { return c; } }, town = (city: string, c: string) => (city ? `${city}, ${land(c)}` : land(c));
const MODES: Record<string, string> = { race: 'Street race', park: 'Stadium, score run', free: 'Stadium, free skate', city: 'Neon Run' }, SITES: Record<string, string> = { golden: 'Golden Hour', neon: 'Neon Bowls', harbor: 'Harbor Plaza' }; // the stadium list itself would pull the 3D engine into this page
const road = (k: string) => ROADS.find((r) => r.id === k)?.name ?? k, site = (k: string) => SITES[k] ?? k, sky = (k: string) => SEASONS.find((s) => s.id === k)?.name ?? k, who = (k: string) => CHARS.find((c) => c.id === k)?.name ?? k;
const placeOf = (r: { mode: string; place: string }) => (r.mode === 'race' ? road(r.place) : r.mode === 'city' ? 'Neon Run' : site(r.place)), HOW: Record<string, string> = { done: 'Finished', quit: 'Left midway', live: 'Left midway' };
const RANGES = [['today', 'Today'], ['7', '7 days'], ['30', '30 days'], ['all', 'All time']] as const;

export function analytics(el: El, api: (m: string, p: string) => Promise<any>, say: (e: unknown) => string): HTMLElement {
  const root = el('div', { class: 'an' }), liveBox = el('div', { class: 'card' }, el('p', { class: 'dim' }, 'Loading')), body = el('div', { class: 'an' }), people = el('div', { class: 'card' }), main = el('div', { class: 'an' }), one = el('div', { class: 'an', hidden: true });
  let range: string = '7', kind = '', q = '', measure: 'visitors' | 'players' | 'runs' | 'secs' = 'players', turn = 0, ask = 0, report: Report | undefined;
  const table = (heads: string[], rows: (Node | string)[][], num = 99) => el('div', { class: 'scroll' }, el('table', { class: 'tight' }, el('tr', {}, ...heads.map((h, i) => el('th', { class: i >= num ? 'num' : undefined }, h))), ...rows.map((r) => el('tr', {}, ...r.map((c, i) => el('td', { class: i >= num ? 'num' : undefined }, c))))));
  const name = (id: string, n: string) => el('button', { class: 'link', onclick: () => void show(id) }, n || 'No name');
  const tabs = (label: string, list: readonly (readonly [string, string])[], now: string, pick: (v: string) => void) => { const box = el('div', { class: 'seg', role: 'group', 'aria-label': label }, ...list.map(([v, t]) => el('button', { 'aria-pressed': v === now ? 'true' : 'false', onclick: (e: any) => { box.querySelectorAll('button').forEach((b: any) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); pick(v); } }, t))); return box; };

  // ---- now
  const doing = (v: Live['here'][number]) => (v.state === 'play' && v.run ? `${placeOf(v.run)}${v.run.season ? `, ${sky(v.run.season)}` : ''}${v.run.online ? ', with friends' : ''}` : 'In the menu'), gear = (v: { model: string; os: string }) => `${v.model}, ${v.os}`;
  let leftOpen = false;
  async function live() {
    try { const d: Live = await api('GET', 'stats/live'), play = d.here.filter((v) => v.state === 'play').length;
      liveBox.replaceChildren(el('div', { class: 'row' }, el('h3', { class: 'grow' }, 'Right now'), el('span', { class: 'dim' }, `Updated ${new Date(d.now).toLocaleTimeString('en-GB', { timeZone: ZONE, hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true })}`)),
        el('div', { class: 'nums' }, el('div', {}, el('b', {}, n0(d.here.length)), 'in the game'), el('div', {}, el('b', {}, n0(play)), 'playing a run'), el('div', {}, el('b', {}, n0(d.here.length - play)), 'in the menu')),
        d.here.length ? table(['Player', 'Doing', 'From', 'Device', 'Browser', 'Here for'], d.here.map((v) => [name(v.visitor, v.name), doing(v), town(v.city, v.country), gear(v), v.browser, span((d.now - v.at) / 1000)])) : el('p', { class: 'dim' }, 'Nobody is in the game at the moment.'),
        el('details', { open: leftOpen, ontoggle: (e: any) => { leftOpen = e.currentTarget.open; } }, el('summary', {}, `Left in the last hour: ${n0(d.left.length)}`), d.left.length ? table(['Player', 'Left', 'Last played', 'From', 'Device', 'Browser', 'Stayed'], d.left.map((v) => [name(v.visitor, v.name), ago(d.now - v.last), v.run ? placeOf(v.run) : 'Did not play', town(v.city, v.country), gear(v), v.browser, span(v.secs)])) : el('p', { class: 'dim' }, 'Nobody.')));
    } catch (e) { const m = say(e); if (!m) return false; liveBox.querySelector('.err')?.remove(); liveBox.append(el('p', { class: 'err' }, `Could not refresh: ${m}`)); } return true;
  }
  const loop = async () => { if (turn && !root.isConnected) return; turn++; if (!document.hidden && !(await live())) return; setTimeout(loop, 10_000); };

  // ---- charts
  function columns(list: { label: string; tick: string; v: number }[], fmt: (n: number) => string, label: string) {
    const max = Math.max(1, ...list.map((x) => x.v)), step = [1, 2, 5, 10].map((k) => k * 10 ** Math.floor(Math.log10(max))).find((s) => s * 2 >= max)!, top = fmt === n0 ? Math.max(2, step * 2) : max, tip = el('div', { class: 'tip', hidden: true }), every = Math.ceil(list.length / (innerWidth < 820 ? 5 : 8)), peak = list.findIndex((x) => x.v === max);
    const on = (e: any) => { const c = e.currentTarget as HTMLElement, x = list[Number(c.dataset.i)]; tip.replaceChildren(el('b', {}, fmt(x.v)), el('span', {}, x.label)); tip.hidden = false; const w = tip.offsetWidth, mid = c.offsetLeft + c.offsetWidth / 2; tip.style.left = `${Math.max(0, Math.min((c.parentElement as HTMLElement).offsetWidth - w, mid - w / 2))}px`; }, off = () => { tip.hidden = true; };
    return el('div', { class: 'chart' }, el('div', { class: 'ys', 'aria-hidden': 'true' }, el('span', {}, fmt(top)), el('span', {}, fmt(top / 2)), el('span', {}, '0')), el('div', { class: 'cols', role: 'group', 'aria-label': label, style: `grid-template-columns:repeat(${list.length},minmax(0,1fr))` }, ...list.map((x, i) => el('div', { class: 'col', tabindex: 0, role: 'img', 'aria-label': `${x.label}: ${fmt(x.v)}`, 'data-i': i, onpointerenter: on, onpointerleave: off, onfocus: on, onblur: off }, el('i', { style: `height:${(x.v / top) * 100}%` }, i === peak && x.v > 0 && el('em', {}, fmt(x.v))), i % every === 0 && el('span', {}, x.tick))), tip));
  }
  /** One row for each thing; the bar shows time really played, the best sign that people like it. */
  const bars = (title: string, first: string, rows: { k: string; secs: number; cells: string[] }[], heads: string[], note = '') => { const max = Math.max(1, ...rows.map((r) => r.secs)); return el('div', { class: 'card' }, el('h3', {}, title), note && el('p', { class: 'dim' }, note), rows.length ? el('div', { class: 'scroll' }, el('table', { class: 'tight' }, el('tr', {}, el('th', {}, first), el('th', {}, 'Time played'), ...heads.map((h) => el('th', { class: 'num' }, h))), ...rows.map((r) => el('tr', {}, el('td', {}, r.k), el('td', { class: 'meter' }, el('span', {}, el('i', { style: `width:${(r.secs / max) * 100}%` })), span(r.secs)), ...r.cells.map((c) => el('td', { class: 'num' }, c)))))) : el('p', { class: 'dim' }, 'Nothing in this period.')); };
  const runs = (title: string, first: string, list: Report['roads'], label: (k: string) => string) => bars(title, first, list.map((r: any) => ({ k: label(r.k), secs: r.secs, cells: [n0(r.runs), n0(r.players), span(r.secs / r.runs), r.timed ? pct(r.done, r.timed) : 'No end'] })), ['Runs', 'Players', 'Average run', 'Finished']);
  const visits = (title: string, first: string, list: Report['countries'], label: (r: any) => string = (r) => r.k || 'Unknown') => bars(title, first, list.map((r: any) => ({ k: label(r), secs: r.secs, cells: [n0(r.visitors), n0(r.players), n0(r.runs)] })), ['Visitors', 'Played', 'Runs']);

  // ---- the period
  function facts(d: Report) {
    const best = (l: any[]) => l.find((r) => r.secs > 0), t = d.totals, of = (r: any) => `${span(r.secs)}, ${pct(r.secs, t.secs)} of all play`, out: [string, string, string][] = [], add = (a: string, r: any, b: (r: any) => string) => { if (r) out.push([a, b(r), of(r)]); };
    add('Most played road', best(d.roads), (r) => road(r.k)); add('Most played weather', best(d.seasons), (r) => sky(r.k)); add('Most played stadium', best(d.sites), (r) => site(r.k)); add('Most play comes from', best(d.cities) ?? best(d.countries), (r) => (r.c !== undefined ? town(r.k, r.c) : land(r.k))); add('Most used device', best(d.models), (r) => r.k); add('Most used browser', best(d.browsers), (r) => r.k); add('Best source of players', best(d.sources), (r) => r.k);
    const h = d.hours.indexOf(Math.max(...d.hours)); if (d.hours[h]) out.push(['Busiest hour', `${hour(h)} to ${hour((h + 1) % 24)}`, `${n0(d.hours[h])} runs started, Bangladesh time`]); return out;
  }
  function days(d: Report) {
    let list: any[] = d.days.map((x: any) => ({ ...x, label: new Date(x.at).toLocaleDateString('en-GB', { timeZone: ZONE, weekday: 'short', day: 'numeric', month: 'short' }), tick: new Date(x.at).toLocaleDateString('en-GB', { timeZone: ZONE, day: 'numeric', month: 'short' }) }));
    // people cannot be added up across days, so a long period shows its last 60 days instead of months
    const cut = list.length > 60; list = list.slice(-60); const box = el('div', {}), draw = () => box.replaceChildren(columns(list.map((x) => ({ ...x, v: x[measure] })), measure === 'secs' ? span : n0, 'By day'));
    draw(); return el('div', { class: 'card' }, el('div', { class: 'row' }, el('h3', { class: 'grow' }, cut ? 'Day by day, last 60 days' : 'Day by day'), tabs('Show', [['visitors', 'Visitors'], ['players', 'Players'], ['runs', 'Runs'], ['secs', 'Time played']], measure, (v) => { measure = v as typeof measure; draw(); })), box);
  }
  function paint() {
    const d = report!, t = d.totals, b = d.before, usable = b && d.since !== null && d.since <= d.from - (d.now - d.from) * 0.5, prev = (a: number, was?: number) => (usable && was ? `${a >= was ? '+' : '-'}${Math.abs(Math.round((a / was - 1) * 100))}% on the ${range === 'today' ? 'day' : `${range} days`} before` : ' '), tile = (v: string, l: string, s: string) => el('div', {}, el('b', {}, v), l, el('small', { class: 'dim' }, s)), f = facts(d);
    body.replaceChildren(el('div', { class: 'card' }, el('div', { class: 'nums' }, tile(n0(t.visitors), 'opened the game', prev(t.visitors, b?.visitors)), tile(n0(t.players), 'played', t.visitors ? `${pct(t.players, t.visitors)} of visitors` : ' '), tile(n0(t.runs), 'runs', prev(t.runs, b?.runs)), tile(span(t.secs), 'time played', prev(t.secs, b?.secs)), tile(pct(t.done, t.timed) || 'None', 'of runs finished', ' '), tile(n0(t.back), 'came back another day', t.visitors ? `${pct(t.back, t.visitors)} of visitors` : ' '))),
      f.length ? el('div', { class: 'card' }, el('h3', {}, 'In short'), el('dl', { class: 'facts' }, ...f.map(([a, v, s]) => el('div', {}, el('dt', {}, a), el('dd', {}, v), el('small', { class: 'dim' }, s))))) : false,
      days(d), el('div', { class: 'card' }, el('h3', {}, 'Runs started by hour of the day'), el('p', { class: 'dim' }, 'Bangladesh time'), columns(d.hours.map((v, h) => ({ label: `${hour(h)} to ${hour((h + 1) % 24)}`, tick: hour(h), v })), n0, 'By hour')),
      el('h3', { class: 'part' }, 'What they play'), runs('Roads', 'Road', d.roads, road), runs('Weather', 'Weather', d.seasons, sky), runs('Game modes', 'Mode', d.modes, (k) => MODES[k] ?? k), runs('Stadiums', 'Stadium', d.sites, site), runs('Riders', 'Rider', d.riders, who),
      el('h3', { class: 'part' }, 'Where they come from'), visits('Countries', 'Country', d.countries, (r) => land(r.k)), visits('Cities', 'City', d.cities, (r) => town(r.k, r.c)), visits('How they found the game', 'Source', d.sources), el('p', { class: 'dim' }, 'Cities are estimated from the internet connection and can be wrong, most often on mobile data.'),
      el('h3', { class: 'part' }, 'What they play on'), visits('Kind of device', 'Device', d.devices), visits('Models', 'Model', d.models), visits('Systems', 'System', d.systems), visits('Browsers', 'Browser', d.browsers));
  }
  const list = el('div', {}), find = el('input', { class: 'grow', placeholder: 'Search names', 'aria-label': 'Search names', oninput: (e: any) => { q = e.target.value; clearTimeout(ask); ask = window.setTimeout(() => void folk(), 300); } });
  people.append(el('div', { class: 'row' }, el('h3', { class: 'grow' }, 'Players in this period'), tabs('Who', [['', 'Everyone'], ['played', 'Played'], ['opened', 'Only opened']], kind, (v) => { kind = v; void folk(); })), find, list);
  let serial = 0; async function folk() {
    const me = ++serial; try { const { players: p } = await api('GET', `stats/players?range=${range}&kind=${kind}&q=${encodeURIComponent(q.trim())}`); if (me !== serial) return;
      list.replaceChildren(p.length ? table(['Player', 'Last here', 'From', 'Device', 'Browser', 'Visits', 'Runs', 'Time played', 'Best score'], p.map((v: any) => [name(v.visitor, v.name), v.on ? 'Here now' : when(v.last), town(v.city, v.country), v.model, v.browser, n0(v.visits), v.runs ? n0(v.runs) : 'Did not play', v.runs ? span(v.secs) : '', v.best ? n0(v.best) : '']), 5) : el('p', { class: 'dim' }, q ? 'No names match.' : 'Nobody in this period.'), p.length === 200 ? el('p', { class: 'dim' }, 'Showing the 200 who played longest.') : '');
    } catch (e) { if (me === serial) list.replaceChildren(el('p', { class: 'err' }, say(e))); }
  }
  let pull = 0; async function load() { const me = ++pull; body.style.opacity = report ? '.5' : ''; void folk(); try { const d = await api('GET', `stats/report?range=${range}`); if (me !== pull) return; report = d; paint(); } catch (e) { if (me === pull) body.replaceChildren(el('p', { class: 'err' }, say(e)), el('div', {}, el('button', { class: 'btn', onclick: () => void load() }, 'Try again'))); } if (me === pull) body.style.opacity = ''; }

  // ---- one player
  let kept = 0; async function show(id: string) {
    kept = scrollY; const back = el('div', {}, el('button', { class: 'btn', onclick: () => { one.hidden = true; main.hidden = false; scrollTo(0, kept); } }, 'Back to everyone')); main.hidden = true; one.hidden = false; one.replaceChildren(back, el('p', { class: 'dim' }, 'Loading')); scrollTo(0, 0);
    try { const d: Player = await api('GET', `stats/player?id=${id}`), t = d.totals, v0 = d.visits[0];
      one.replaceChildren(back, el('div', { class: 'card' }, el('h3', {}, v0.name || 'No name'), el('p', { class: 'dim' }, `${v0.on ? 'Here now' : `Last here ${when(v0.last)}`}. First came ${when(t.first)}.`), el('div', { class: 'nums' }, ...[[n0(t.visits), 'visits'], [n0(t.runs), 'runs'], [span(t.secs), 'time played'], [n0(t.best), 'best score']].map(([a, b]) => el('div', {}, el('b', {}, a), b)))),
        ...d.visits.map((v) => el('div', { class: 'card' }, el('div', { class: 'row' }, el('h3', { class: 'grow' }, when(v.at)), el('span', { class: 'dim' }, v.on ? 'Here now' : `Stayed ${span(v.secs)}`)), el('p', { class: 'dim' }, [town([v.city, v.region].filter((x, i, a) => x && a.indexOf(x) === i).join(', '), v.country), v.model, v.os, v.browser, `came from: ${v.source}`].join(' · ')),
          v.runs.length ? table(['Started', 'Mode', 'Place', 'Weather', 'Rider', 'Ending', 'Played', 'Score'], v.runs.map((r: any, i: number) => [when(r.at), (MODES[r.mode] ?? r.mode) + (r.online ? ', with friends' : ''), placeOf(r), r.season ? sky(r.season) : '', r.rider ? who(r.rider) : '', r.how === 'live' && v.on && v.state === 'play' && !i ? 'Playing now' : r.mode === 'free' ? 'No end' : HOW[r.how], span(r.secs), r.score ? n0(r.score) : '']), 6) : el('p', { class: 'dim' }, 'Opened the game but did not play.'))));
    } catch (e) { one.replaceChildren(back, el('p', { class: 'err' }, say(e))); }
  }
  main.append(liveBox, tabs('Period', RANGES, range, (v) => { range = v; void load(); }), body, people); root.append(main, one); void loop(); void load(); return root;
}
