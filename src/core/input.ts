/** Keyboard, touch and gamepad merged into one action state. */
export interface Actions { steer: number; push: boolean; brake: boolean; jump: boolean; slide: boolean; flip: boolean; shuv: boolean; grab: boolean }
type Key = keyof Omit<Actions, 'steer'>;
const MAP: Record<string, Key | 'left' | 'right'> = {
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyW: 'push', ArrowUp: 'push', KeyS: 'brake', ArrowDown: 'brake',
  Space: 'jump', ShiftLeft: 'slide', ShiftRight: 'slide', KeyJ: 'flip', KeyK: 'shuv', KeyL: 'grab', KeyQ: 'flip', KeyE: 'shuv', KeyF: 'grab',
};
export class Input {
  readonly now: Actions = { steer: 0, push: false, brake: false, jump: false, slide: false, flip: false, shuv: false, grab: false };
  readonly pressed = new Set<string>();
  readonly released = new Set<string>();
  /** written by the touch layer */
  readonly touch: Actions & { active: boolean } = { active: false, steer: 0, push: false, brake: false, jump: false, slide: false, flip: false, shuv: false, grab: false };
  private keys = new Set<string>(); private prev: Partial<Record<Key, boolean>> = {}; private padPause = false;
  onPause?: () => void; onRestart?: () => void;
  constructor() {
    addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement;
      if (t?.tagName === 'INPUT') return;
      if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) this.onPause?.(); return; }
      if (e.code === 'KeyR' && !e.repeat) this.onRestart?.();
      const a = MAP[e.code]; if (!a) return;
      if (t?.tagName !== 'BUTTON' && t?.tagName !== 'SELECT') e.preventDefault();
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }
  clear() { this.keys.clear(); this.pressed.clear(); this.released.clear(); }
  update() {
    const n = this.now, on = (a: string) => { for (const k of this.keys) if (MAP[k] === a) return true; return false; };
    const pad = navigator.getGamepads?.().find((g) => g?.connected);
    const b = (i: number) => !!pad?.buttons[i]?.pressed, ax = pad ? pad.axes[0] : 0, t = this.touch;
    n.steer = (on('right') ? 1 : 0) - (on('left') ? 1 : 0) || (Math.abs(ax) > 0.15 ? ax : 0) || t.steer;
    n.push = on('push') || b(7) || t.push; n.brake = on('brake') || b(6) || t.brake; n.jump = on('jump') || b(0) || t.jump;
    n.slide = on('slide') || b(5) || t.slide; n.flip = on('flip') || b(2) || t.flip; n.shuv = on('shuv') || b(3) || t.shuv; n.grab = on('grab') || b(1) || t.grab;
    if (b(9) && !this.padPause) this.onPause?.();
    this.padPause = b(9);
    this.pressed.clear(); this.released.clear();
    for (const k of ['push', 'brake', 'jump', 'slide', 'flip', 'shuv', 'grab'] as Key[]) {
      if (n[k] && !this.prev[k]) this.pressed.add(k);
      if (!n[k] && this.prev[k]) this.released.add(k);
      this.prev[k] = n[k];
    }
  }
}
