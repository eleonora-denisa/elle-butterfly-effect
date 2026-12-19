import * as THREE from 'three';
import type { Shot, Ctx, CamKey } from './types';
import { clamp, smoothstep, lerp } from '../util/math';
import { Kind, Region, TOTAL_INSTANCES } from '../butterfly/geometry';
import { setRich } from './capture';
// genuine project source, shown verbatim in video 04 (bundled only into the capture chunk)
import wordsSrc from '../butterfly/words.ts?raw';
import geometrySrc from '../butterfly/geometry.ts?raw';

/**
 * The five social videos, written as deterministic scripts. Times are seconds from the first frame.
 * Portrait 1080 × 1920. Text slots are only rendered in the "edited" pass.
 */

const KICKER = 'elle.exe · no. 002';

function excerpt(src: string, startMarker: string, lines: number): string {
  const all = src.split('\n');
  const i = all.findIndex((l) => l.includes(startMarker));
  if (i < 0) return '';
  const chunk = all.slice(i, i + lines);
  const indent = Math.min(...chunk.filter((l) => l.trim()).map((l) => l.match(/^ */)![0].length));
  return chunk.map((l) => l.slice(indent)).join('\n');
}

const CODE = [
  {
    title: 'src/butterfly/geometry.ts — words follow the wing like engraving',
    body: excerpt(geometrySrc, 'const contours = (ds: number, emit: boolean)', 17),
  },
  {
    title: 'src/butterfly/words.ts — 12,000 words flap on the GPU',
    body: excerpt(wordsSrc, '// ── wing articulation', 16),
  },
];

/** Full-frame view of the butterfly for a portrait 9:16 canvas. */
function full(c: Ctx, t: number, k = 1, y = 0.05): CamKey {
  return { t, p: [0, y, c.exp.fitDistance * k], l: [0, y, 0], fov: 32 };
}

/** Pick a readable word on the right forewing near a local point, optionally matching text. */
function findWord(c: Ctx, x: number, y: number, match?: (text: string) => boolean): number {
  const d = c.exp.data;
  let best = -1, bestD = Infinity;
  for (let i = 0; i < d.count; i++) {
    if (d.region[i] !== Region.RightFore && d.region[i] !== Region.RightHind) continue;
    if (d.kind[i] === Kind.Margin) continue;
    const text = c.exp.atlas.entries[c.exp.words.phraseIndex[i]].text;
    if (match && !match(text)) continue;
    const dd = (d.base[i * 3] - x) ** 2 + (d.base[i * 3 + 1] - y) ** 2;
    if (dd < bestD) { bestD = dd; best = i; }
  }
  return best;
}

/** Cursor that glides along a list of local wing points (screen positions follow the flapping wing). */
function glide(c: Ctx, t: number, t0: number, t1: number, pts: [number, number][]): void {
  if (t < t0 || t > t1) return;
  const u = clamp((t - t0) / (t1 - t0)) * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(u));
  const f = smoothstep(0, 1, u - i);
  const x = lerp(pts[i][0], pts[i + 1][0], f);
  const y = lerp(pts[i][1], pts[i + 1][1], f);
  const [nx, ny] = c.screenOfLocal(x, y);
  c.pointer(nx, ny);
}

const fixedPose = (c: Ctx, yaw: number, pitch: number, roll = 0) => {
  c.exp.poseOverride = { yaw, pitch, roll };
};

export const SHOTS: Record<string, Shot> = {
  // ─────────────────────────────────────────────────────────────────────────
  '01-viral-hero': {
    title: 'the viral hero',
    duration: 18,
    cover: 16.6,
    flash: [11.32],
    setup(c) {
      c.exp.setFormed();
      c.exp.v.flapAmp = 0.1;
      c.exp.capturePick = true;
      fixedPose(c, 0.16, -0.12);
      (c.exp.words.uniforms.uDof.value as THREE.Vector2).set(1.45, 1.6);
      this.camera = [
        { t: 0, p: [1.18, 1.7, 1.5], l: [1.5, 1.5, 0.1], fov: 30 },
        { t: 2.0, p: [1.62, 1.42, 1.36], l: [1.92, 1.28, 0.1], fov: 30 },
        { t: 4.0, p: [2.18, 0.98, 1.5], l: [2.35, 0.98, 0.12], fov: 31 },
        full(c, 6.8, 0.92, 0.1),
        full(c, 10.8, 0.86, 0.05),
        full(c, 13.6, 1.0, 0.3),
        full(c, 18, 1.14, 0.95),
      ];
    },
    update(c, t) {
      const e = c.exp;
      e.v.flapAmp = lerp(0.1, 1, smoothstep(4.2, 7.2, t));
      const dof = 1.6 * (1 - smoothstep(3.6, 5.4, t));
      (e.words.uniforms.uDof.value as THREE.Vector2).set(lerp(1.45, 1.7, smoothstep(0, 4, t)), dof);
      if (t < 7.2) fixedPose(c, lerp(0.16, 0.02, smoothstep(3.5, 7, t)), -0.12);
      else e.poseOverride = null;
      glide(c, t, 7.3, 10.6, [[2.4, 1.6], [1.8, 1.0], [2.6, 0.7], [1.6, -0.9], [1.1, -1.6], [0.5, -0.4]]);
      c.once('tap-wing', 9.0, () => { const [x, y] = c.screenOfLocal(2.3, 0.75); c.tapAt(x, y); });
      if (t > 10.6 && t < 11.3) {
        const [x0, y0] = c.screenOfLocal(0.5, -0.4);
        const [x1, y1] = c.screenOfLocal(0, -0.3);
        const f = smoothstep(10.6, 11.2, t);
        c.pointer(lerp(x0, x1, f), lerp(y0, y1, f));
      }
      c.once('release', 11.3, () => {
        const [x, y] = c.screenOfLocal(0, -0.3);
        c.tapAt(x, y, true);
        e.release(2.4);
      });
      c.once('hide', 12.0, () => c.hidePointer());
      c.when('heart', () => t >= 13.8 && e.chapter === 'swarm', () => e.gatherHeart(2.4));
    },
    text: [
      { slot: 'kicker', text: KICKER, from: 0, to: 18 },
      { slot: 'hook', text: 'i coded what *falling in love* feels like.', from: 0, to: 3.9, fade: 0.3 },
      { slot: 'mid', text: '12,000 words. *one butterfly.*', from: 4.1, to: 7.0 },
      { slot: 'hook', text: 'you still give me *butterflies.*', from: 15.4, to: 18, fade: 0.6 },
      { slot: 'cta', text: 'comment BUTTERFLY for the free prompt ♡', from: 16.2, to: 18, fade: 0.4 },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────────
  '02-instead-of-i-love-you': {
    title: 'instead of saying i love you',
    duration: 14,
    cover: 13.2,
    setup(c) {
      c.setGift({ to: 'mila', from: '', msg: '', date: '', mood: 'still' });
      c.exp.setAssembling(5.2, 0.24);
      c.exp.capturePick = true;
      this.camera = [
        { t: 0, p: [-7.5, 2.2, 21], l: [0, 0.2, 0], fov: 32 },
        { t: 5.5, p: [3.5, 0.6, 23.5], l: [0, 0.1, 0], fov: 32 },
        full(c, 8.4, 0.95, 0.05),
        full(c, 11.4, 1.0, 0.4),
        full(c, 14, 1.13, 0.95),
      ];
    },
    update(c, t) {
      const e = c.exp;
      glide(c, t, 6.0, 8.0, [[2.6, 1.7], [2.0, 1.1], [2.7, 0.5], [1.7, -0.7]]);
      c.when('release', () => t >= 8.2 && e.chapter === 'explore', () => { c.hidePointer(); e.release(2.2); });
      c.when('heart', () => t >= 10.5 && e.chapter === 'swarm', () => e.gatherHeart(2.3));
    },
    finale: { from: 12.0 },
    text: [
      { slot: 'kicker', text: KICKER, from: 0, to: 14 },
      { slot: 'hook', text: 'instead of saying *i love you*, i coded this.', from: 0, to: 4.6, fade: 0.3 },
      { slot: 'cta', text: 'send this to someone who gives you butterflies.', from: 12.4, to: 14 },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────────
  '03-butterfly-effect': {
    title: 'the butterfly effect',
    duration: 11,
    cover: 6.6,
    phrases: false,
    setup(c) {
      c.exp.setFormed();
      this.camera = [
        full(c, 0, 0.94, 0.05),
        full(c, 2.2, 0.9, 0.05),
        full(c, 4.0, 1.02, 0.25),
        full(c, 7.0, 1.1, 0.95),
        full(c, 8.6, 1.08, 0.7),
        full(c, 11, 0.94, 0.05),
      ];
    },
    update(c, t) {
      const e = c.exp;
      if (t > 0.7 && t < 2.3) {
        const [x, y] = c.screenOfLocal(0, -0.25);
        c.pointer(x, y);
      }
      c.once('tap', 2.2, () => {
        const [x, y] = c.screenOfLocal(0, -0.25);
        c.tapAt(x, y, true);
        e.release(1.9);
      });
      c.once('hide', 2.8, () => c.hidePointer());
      c.when('heart', () => t >= 4.15 && e.chapter === 'swarm', () => e.gatherHeart(2.1));
      c.when('reform', () => t >= 7.6 && e.chapter === 'heart', () => e.reform(1.75));
    },
    text: [
      { slot: 'kicker', text: KICKER, from: 0, to: 11 },
      { slot: 'hook', text: 'wait for the *butterfly effect…*', from: 0, to: 2.6, fade: 0.3 },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────────
  '04-from-words-to-art': {
    title: 'from words to art',
    duration: 22,
    cover: 4.6,
    flash: [7.0],
    setup(c) {
      c.exp.setFormed();
      c.exp.v.flapAmp = 0.08;
      fixedPose(c, -0.1, -0.1);
      (c.exp.words.uniforms.uDof.value as THREE.Vector2).set(1.05, 1.4);
      this.camera = [
        { t: 0, p: [1.5, -0.95, 1.05], l: [1.66, -1.04, 0.05], fov: 30 },
        { t: 3.0, p: [1.78, -1.12, 1.35], l: [1.72, -1.06, 0.05], fov: 30 },
        { t: 6.8, p: [1.0, -0.2, 6.5], l: [1.3, -0.3, 0], fov: 32, hold: true },
        full(c, 7.0, 0.98, 0.05),
        full(c, 12, 0.92, 0.05),
        full(c, 16.5, 0.94, 0.1),
        full(c, 22, 1.13, 0.95),
      ];
    },
    update(c, t) {
      const e = c.exp;
      (e.words.uniforms.uDof.value as THREE.Vector2).set(lerp(1.05, 1.35, smoothstep(0, 3, t)), 1.4 * (1 - smoothstep(2.6, 4.4, t)));
      e.words.uniforms.uXray.value = smoothstep(3.0, 4.2, t) * (1 - smoothstep(6.4, 6.95, t));
      if (t < 7) e.v.flapAmp = 0.08;
      c.once('assemble', 7.0, () => {
        e.poseOverride = null;
        e.setAssembling(4.6, 0.3);
      });
      c.once('pick', 12.0, () => { e.capturePick = true; });
      glide(c, t, 12.3, 14.8, [[2.5, 1.5], [1.9, 0.9], [1.4, -0.8], [0.4, -0.4]]);
      c.once('release', 15.2, () => {
        const [x, y] = c.screenOfLocal(0, -0.3);
        c.tapAt(x, y, true);
        e.release(2.4);
      });
      c.once('hide', 15.8, () => c.hidePointer());
      c.when('heart', () => t >= 17.7 && e.chapter === 'swarm', () => e.gatherHeart(2.5));
    },
    overlay(c, t) {
      const L = c.layer;
      // code panel (genuine source) while the words assemble behind it
      const block = t < 9.6 ? 0 : 1;
      const o = clamp(Math.min(smoothstep(7.15, 7.6, t), 1 - smoothstep(11.6, 12.1, t)));
      L.code.style.opacity = String(o);
      const cb = CODE[block];
      if (L.codeTitle.textContent !== cb.title) {
        L.codeTitle.textContent = cb.title;
        L.codeBody.textContent = cb.body;
      }
      const swap = Math.exp(-Math.pow((t - 9.6) / 0.12, 2));
      L.codeBody.style.opacity = String(1 - swap);
      // live instance counter: the draw call really renders only `shown` instances while it counts
      // up, and the number printed is read back from the geometry itself
      const so = clamp(Math.min(smoothstep(3.4, 3.9, t), 1 - smoothstep(6.5, 6.95, t)));
      L.stat.style.opacity = String(so);
      const geo = c.exp.words.geometry;
      geo.instanceCount = t < 3.4 || t > 5.6 ? TOTAL_INSTANCES : Math.max(1, Math.round(TOTAL_INSTANCES * smoothstep(3.4, 5.4, t)));
      setRich(L.stat, `${geo.instanceCount.toLocaleString('en-US')} *text instances* · 1 draw call`);
    },
    text: [
      { slot: 'kicker', text: KICKER, from: 0, to: 22 },
      { slot: 'hook', text: 'this butterfly *isn’t an image.*', from: 0, to: 3.2, fade: 0.3 },
      { slot: 'mid', text: '12,000 rendered *text instances*', from: 3.4, to: 6.9 },
      { slot: 'hook', text: 'procedural wings, *real words*', from: 12.2, to: 15.0 },
      { slot: 'cta', text: 'comment BUTTERFLY for the prompt.', from: 19.4, to: 22 },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────────
  '05-personalized-gift': {
    title: 'a personalized digital gift',
    duration: 20,
    cover: 19.2,
    setup(c) {
      c.exp.setFormed();
      c.exp.v.flapAmp = 0.8;
      this.camera = [
        full(c, 0, 0.9, 0.05),
        full(c, 8.0, 0.98, 0.05),
      ];
    },
    update(c, t) {
      const e = c.exp;
      const panel = document.getElementById('gift') as HTMLDialogElement;
      const type = (id: string, text: string, t0: number, t1: number) => {
        if (t < t0) return;
        const n = Math.round(text.length * clamp((t - t0) / (t1 - t0)));
        const input = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement;
        const v = text.slice(0, n);
        if (input.value !== v) {
          input.value = v;
          input.dispatchEvent(new Event('input'));
        }
      };
      c.once('open', 2.3, () => { c.panel.fill(null); c.panel.open(); document.body.classList.add('cap-dialog'); });
      if (t > 2.3 && t < 8) {
        type('g-to', 'mila', 2.8, 3.3);
        type('g-from', 'sam', 3.6, 4.0);
        type('g-msg', 'you make ordinary days feel like summer', 4.2, 6.4);
        c.once('focus-to', 2.75, () => (document.getElementById('g-to') as HTMLElement).focus());
        c.once('focus-from', 3.55, () => (document.getElementById('g-from') as HTMLElement).focus());
        c.once('focus-msg', 4.15, () => (document.getElementById('g-msg') as HTMLElement).focus());
        c.once('mood', 6.8, () => {
          const r = panel.querySelector('input[value="still"]') as HTMLInputElement;
          r.checked = true;
          r.focus();
        });
        c.once('press', 7.5, () => document.getElementById('g-preview')!.classList.add('is-pressed'));
      }
      c.once('preview', 7.9, () => {
        document.getElementById('g-preview')!.classList.remove('is-pressed');
        c.panel.close();
        document.body.classList.remove('cap-dialog');
        c.setGift({ to: 'mila', from: 'sam', msg: 'you make ordinary days feel like summer', date: '', mood: 'still' });
        e.setAssembling(2.8, 0.2);
      });
      // macro on the woven-in personal phrase, then pull back
      c.once('macro', 10.3, () => {
        e.v.flapAmp = 0.1;
        fixedPose(c, 0.1, -0.1);
        const i = findWord(c, 1.9, 1.2, (s) => s === 'for mila');
        const w = c.worldOfInstance(i >= 0 ? i : 0);
        this.camera = [
          full(c, 0, 0.9, 0.05),
          full(c, 10.3, 0.98, 0.05),
          { t: 11.1, p: [w.x + 0.12, w.y - 0.05, w.z + 1.05], l: [w.x, w.y, w.z], fov: 30, hold: true },
          { t: 12.2, p: [w.x + 0.02, w.y + 0.02, w.z + 0.95], l: [w.x, w.y, w.z], fov: 30, hold: true },
          full(c, 13.4, 0.98, 0.1),
          full(c, 15.6, 1.04, 0.5),
          full(c, 17.4, 1.13, 0.95),
          full(c, 20, 1.15, 0.95),
        ];
        (e.words.uniforms.uDof.value as THREE.Vector2).set(w.distanceTo(new THREE.Vector3(w.x + 0.12, w.y - 0.05, w.z + 1.05)), 2.2);
      });
      if (t > 12.2) {
        (e.words.uniforms.uDof.value as THREE.Vector2).setY(2.2 * (1 - smoothstep(12.2, 13.0, t)));
        e.v.flapAmp = lerp(0.1, 1, smoothstep(12.4, 13.4, t));
        if (t > 13) e.poseOverride = null;
      }
      c.when('release', () => t >= 13.4 && e.chapter === 'explore', () => e.release(1.9));
      c.when('heart', () => t >= 15.0 && e.chapter === 'swarm', () => e.gatherHeart(2.1));
    },
    finale: { from: 16.8 },
    phrases: false,
    text: [
      { slot: 'kicker', text: KICKER, from: 0, to: 20 },
      { slot: 'hook', text: 'imagine receiving *this* instead of a text.', from: 0, to: 2.3, fade: 0.3 },
      { slot: 'cta', text: 'make someone feel butterflies ♡', from: 17.6, to: 20 },
    ],
  },
};
