import { DurableObject } from 'cloudflare:workers';
import type { Pulse } from '../shared/stats';
import { Records, type Range, type Where } from './records';
/** One place for every play record. Answers go out as text: they are only ever passed on to the admin page. */
export class StatBox extends DurableObject {
  private r: Records;
  constructor(ctx: DurableObjectState, env: unknown) { super(ctx, env as any); this.r = new Records((q, ...a) => ctx.storage.sql.exec(q, ...a).toArray()); }
  pulse(p: Pulse, w: Where) { this.r.pulse(p, w); }
  live() { return JSON.stringify(this.r.live()); }
  report(range: Range) { return JSON.stringify(this.r.report(range)); }
  players(range: Range, q: string, kind: string) { return JSON.stringify({ players: this.r.players(range, q, kind) }); }
  player(id: string) { return JSON.stringify(this.r.player(id)); }
}
