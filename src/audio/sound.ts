/**
 * Original synthesised sound: an ambient pad, crystalline chimes, a soft heartbeat and a
 * shimmer for the transformation. Nothing plays until the visitor turns sound on.
 */
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private padGain: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private wet: GainNode | null = null;
  enabled = false;
  private lastChime = 0;

  private ensure(): AudioContext {
    if (this.ctx) return this.ctx;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    // small synthetic hall: decaying stereo noise impulse
    this.reverb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 3.2);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    this.reverb.buffer = ir;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.45;
    this.reverb.connect(this.wet).connect(this.master);

    // pad: Fmaj9-ish, slowly breathing low-pass
    this.padGain = ctx.createGain();
    this.padGain.gain.value = 0.0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.Q.value = 0.4;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 420;
    lfo.connect(lfoGain).connect(lp.frequency);
    lfo.start();
    for (const [f, type, det] of [[87.31, 'sine', 0], [174.6, 'triangle', -6], [220, 'sine', 4], [261.6, 'sine', -3], [329.6, 'triangle', 5], [392, 'sine', 0]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = det;
      const g = ctx.createGain();
      g.gain.value = f < 100 ? 0.5 : 0.18;
      o.connect(g).connect(lp);
      o.start();
    }
    lp.connect(this.padGain);
    this.padGain.connect(this.master);
    this.padGain.connect(this.reverb);
    return ctx;
  }

  async setEnabled(on: boolean): Promise<void> {
    this.enabled = on;
    if (on) {
      const ctx = this.ensure();
      if (ctx.state === 'suspended') await ctx.resume();
      const t = ctx.currentTime;
      this.master!.gain.cancelScheduledValues(t);
      this.master!.gain.setTargetAtTime(0.9, t, 0.4);
      this.padGain!.gain.setTargetAtTime(0.05, t, 1.5);
    } else if (this.ctx) {
      const t = this.ctx.currentTime;
      this.master!.gain.cancelScheduledValues(t);
      this.master!.gain.setTargetAtTime(0, t, 0.15);
    }
  }

  private voice(freq: number, when: number, dur: number, gain: number, modRatio = 3.5, modIndex = 1.2): void {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modG = ctx.createGain();
    const g = ctx.createGain();
    car.frequency.value = freq;
    mod.frequency.value = freq * modRatio;
    modG.gain.setValueAtTime(freq * modIndex, when);
    modG.gain.exponentialRampToValueAtTime(freq * 0.01, when + dur * 0.6);
    mod.connect(modG).connect(car.frequency);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    car.connect(g);
    g.connect(this.master!);
    g.connect(this.reverb!);
    car.start(when);
    mod.start(when);
    car.stop(when + dur + 0.05);
    mod.stop(when + dur + 0.05);
  }

  /** A crystalline chime (phrase discovered, wing touched). Rate limited. */
  chime(seed = Math.random()): void {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastChime < 0.09) return;
    this.lastChime = now;
    const n = PENTA[Math.floor(seed * PENTA.length) % PENTA.length];
    this.voice(698.5 * Math.pow(2, n / 12), now, 2.2, 0.05);
  }

  /** Rising arpeggio when the butterfly completes. */
  shimmer(): void {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 4, 7, 12, 16, 19].forEach((n, i) => this.voice(523.25 * Math.pow(2, n / 12), now + i * 0.09, 2.6, 0.04));
  }

  /** Airy swell for the butterfly effect. */
  release(): void {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 3);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.5;
    bp.frequency.setValueAtTime(400, now);
    bp.frequency.exponentialRampToValueAtTime(5200, now + 2.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.09, now + 1.2);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 3);
    src.connect(bp).connect(g);
    g.connect(this.master!);
    g.connect(this.reverb!);
    src.start(now);
    [0, 7, 12, 19, 24].forEach((n, i) => this.voice(392 * Math.pow(2, n / 12), now + 0.4 + i * 0.22, 2.4, 0.03));
  }

  /** One soft lub-dub. */
  beat(): void {
    if (!this.enabled || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    for (const [dt, amp] of [[0, 0.32], [0.19, 0.2]] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(72, now + dt);
      o.frequency.exponentialRampToValueAtTime(42, now + dt + 0.18);
      g.gain.setValueAtTime(0.0001, now + dt);
      g.gain.exponentialRampToValueAtTime(amp, now + dt + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dt + 0.24);
      o.connect(g).connect(this.master!);
      o.start(now + dt);
      o.stop(now + dt + 0.3);
    }
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}
