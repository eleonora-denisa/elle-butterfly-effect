import { easeInOutCubic, easeOutCubic } from '../util/math';

type Ease = 'linear' | 'out' | 'in' | 'inOut';
const EASES: Record<Ease, (t: number) => number> = {
  linear: (t) => t,
  out: easeOutCubic,
  in: (t) => t * t * t,
  inOut: easeInOutCubic,
};

interface Tween {
  obj: Record<string, number>;
  key: string;
  from: number;
  to: number;
  duration: number;
  delay: number;
  elapsed: number;
  ease: (t: number) => number;
  done?: () => void;
  started: boolean;
}

/** Tiny deterministic tween runner, advanced by the same dt as the simulation. */
export class Tweens {
  private list: Tween[] = [];

  to<T extends object>(obj: T, key: keyof T & string, to: number, duration: number, ease: Ease = 'inOut', done?: () => void, delay = 0): void {
    const o = obj as unknown as Record<string, number>;
    this.list = this.list.filter((t) => !(t.obj === o && t.key === key));
    this.list.push({ obj: o, key, from: o[key], to, duration: Math.max(duration, 1e-4), delay, elapsed: 0, ease: EASES[ease], done, started: false });
  }

  clear(): void {
    this.list = [];
  }

  get active(): number {
    return this.list.length;
  }

  update(dt: number): void {
    const finished: Tween[] = [];
    for (const t of this.list) {
      if (t.delay > 0) {
        t.delay -= dt;
        if (t.delay > 0) continue;
      }
      if (!t.started) {
        t.started = true;
        t.from = t.obj[t.key];
      }
      t.elapsed += dt;
      const k = Math.min(1, t.elapsed / t.duration);
      t.obj[t.key] = t.from + (t.to - t.from) * t.ease(k);
      if (k >= 1) finished.push(t);
    }
    if (finished.length) {
      this.list = this.list.filter((t) => !finished.includes(t));
      for (const t of finished) t.done?.();
    }
  }
}
