import * as THREE from 'three';
import './capture.css';
import type { Experience } from '../app/experience';
import type { UI } from '../ui/ui';
import type { GiftPanel } from '../ui/giftPanel';
import { finalLine, prettyDate, setGiftBase, type Gift } from '../share/gift';
import { flapLocal, Region } from '../butterfly/geometry';
import { clamp, smoothstep } from '../util/math';
import { SHOTS } from './shots';
import type { Shot, Ctx, CamKey } from './types';

/**
 * Cinematic capture mode (?capture). Time is stepped frame by frame, so renders are deterministic
 * and repeatable; the Node script in scripts/render-video.mjs screenshots each frame twice
 * (clean, then with the edited typography) and pipes both into FFmpeg.
 */


/**
 * Smooth camera path through keys: monotone cubic Hermite (Fritsch–Carlson) per component, so the
 * camera never overshoots between keys of very different distances. `hold` keys come to rest.
 */
export function cameraAt(keys: CamKey[], t: number): { p: THREE.Vector3; l: THREE.Vector3; fov: number } {
  const n = keys.length;
  if (t <= keys[0].t || n === 1) return { p: new THREE.Vector3(...keys[0].p), l: new THREE.Vector3(...keys[0].l), fov: keys[0].fov ?? 32 };
  const last = keys[n - 1];
  if (t >= last.t) return { p: new THREE.Vector3(...last.p), l: new THREE.Vector3(...last.l), fov: last.fov ?? 32 };
  let i = 0;
  while (i < n - 2 && t > keys[i + 1].t) i++;
  const h = keys[i + 1].t - keys[i].t;
  const u = (t - keys[i].t) / h;
  const comp = (get: (k: CamKey) => number): number => {
    const slope = (j: number) => (get(keys[j + 1]) - get(keys[j])) / (keys[j + 1].t - keys[j].t);
    const tangent = (j: number): number => {
      if (keys[j].hold || j === 0 || j === n - 1) return 0;
      const s0 = slope(j - 1), s1 = slope(j);
      if (s0 * s1 <= 0) return 0;
      const m = (s0 + s1) / 2;
      const lim = 3 * Math.min(Math.abs(s0), Math.abs(s1));
      return Math.sign(m) * Math.min(Math.abs(m), lim);
    };
    const p0 = get(keys[i]), p1 = get(keys[i + 1]);
    const m0 = tangent(i) * h, m1 = tangent(i + 1) * h;
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
  };
  const vec = (sel: (k: CamKey) => [number, number, number]) =>
    new THREE.Vector3(comp((k) => sel(k)[0]), comp((k) => sel(k)[1]), comp((k) => sel(k)[2]));
  return { p: vec((k) => k.p), l: vec((k) => k.l), fov: comp((k) => k.fov ?? 32) };
}

export interface Layer {
  root: HTMLElement;
  cursor: HTMLElement;
  phrase: HTMLElement;
  finaleFor: HTMLElement;
  finaleLine: HTMLElement;
  finaleNote: HTMLElement;
  finaleSub: HTMLElement;
  code: HTMLElement;
  codeTitle: HTMLElement;
  codeBody: HTMLElement;
  stat: HTMLElement;
  edit: Record<string, HTMLElement>;
  flash: HTMLElement;
  scrim: HTMLElement;
}

function el(tag: string, cls: string, parent: HTMLElement): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  parent.appendChild(e);
  return e;
}

function buildLayer(): Layer {
  const root = el('div', 'cap', document.body);
  const cursor = el('div', 'cap-cursor', root);
  el('span', 'cap-cursor-dot', cursor);
  const phrase = el('p', 'cap-phrase', root);
  const fin = el('div', 'cap-finale', root);
  const finaleFor = el('p', 'cap-finale-for', fin);
  const finaleLine = el('p', 'cap-finale-line', fin);
  const finaleNote = el('p', 'cap-finale-note', fin);
  const finaleSub = el('p', 'cap-finale-sub', fin);
  const code = el('figure', 'cap-code', root);
  const codeTitle = el('figcaption', 'cap-code-title', code);
  const codeBody = el('pre', 'cap-code-body', code);
  const stat = el('p', 'cap-stat', root);
  const editRoot = el('div', 'cap-edit', root);
  const scrim = el('div', 'cap-scrim', editRoot);
  const edit: Record<string, HTMLElement> = {};
  for (const k of ['kicker', 'hook', 'mid', 'cta', 'brand']) edit[k] = el('p', `cap-e cap-${k}`, editRoot);
  const flash = el('div', 'cap-flash', root);
  return { root, cursor, phrase, finaleFor, finaleLine, finaleNote, finaleSub, code, codeTitle, codeBody, stat, edit, flash, scrim };
}

/** Rich text: segments wrapped in *asterisks* become the chrome-pink highlight. */
export function setRich(node: HTMLElement, text: string): void {
  if (node.dataset.text === text) return;
  node.dataset.text = text;
  node.replaceChildren();
  text.split(/(\*[^*]+\*)/).forEach((part) => {
    if (!part) return;
    if (part.startsWith('*')) {
      const em = document.createElement('em');
      em.textContent = part.slice(1, -1);
      node.appendChild(em);
    } else node.appendChild(document.createTextNode(part));
  });
}

export function installCapture(exp: Experience, ui: UI, applyGift: (g: Gift | null) => void, panel: GiftPanel): void {
  document.body.classList.add('capture');
  setGiftBase('https://eleonora-denisa.github.io/elle-butterfly-effect/');
  const layer = buildLayer();
  let shot: Shot | null = null;
  let fps = 60;
  let startTime = 0;
  let shotTime = 0;
  let gift: Gift | null = null;
  let phraseText = '';
  let phraseAt = -10;
  let phraseX = 0, phraseY = 0;
  const fired = new Set<string>();

  exp.on('phrase', (text, x, y) => {
    if (!text) return;
    phraseText = text;
    phraseAt = shotTime;
    phraseX = x;
    phraseY = y;
  });

  const ctx: Ctx = {
    exp,
    ui,
    panel,
    layer: null as unknown as Ctx['layer'],
    get t() { return shotTime; },
    once(key, at, fn) {
      if (shotTime >= at && !fired.has(key)) {
        fired.add(key);
        fn();
      }
    },
    setGift(g) {
      gift = g;
      applyGift(g);
    },
    pointer(nx, ny) {
      const x = nx * innerWidth, y = ny * innerHeight;
      exp.setPointer(x, y, true);
      layer.cursor.style.transform = `translate(${x}px, ${y}px)`;
      layer.cursor.style.opacity = '1';
    },
    hidePointer() {
      exp.pointerLeave();
      layer.cursor.style.opacity = '0';
    },
    tapAt(nx, ny, visualOnly = false) {
      if (!visualOnly) exp.tap(nx * innerWidth, ny * innerHeight, true);
      layer.cursor.dataset.tapAt = String(shotTime);
    },
    when(key, cond, fn) {
      if (!fired.has(key) && cond()) {
        fired.add(key);
        fn();
      }
    },
    screenOfLocal(x, y, z = 0) {
      const v = flapLocal(new THREE.Vector3(), x, y, z, x >= 0 ? Region.RightFore : Region.LeftFore, exp.fore, exp.hind);
      v.applyMatrix4(exp.model).project(exp.camera);
      return [v.x * 0.5 + 0.5, -v.y * 0.5 + 0.5];
    },
    worldOfInstance(i) {
      const d = exp.data;
      const v = flapLocal(new THREE.Vector3(), d.base[i * 3], d.base[i * 3 + 1], d.base[i * 3 + 2], d.region[i], exp.fore, exp.hind);
      return v.applyMatrix4(exp.model);
    },
  };
  ctx.layer = layer;

  const fade = (t: number, a: number, b: number, f = 0.4) => clamp(Math.min(smoothstep(a, a + f, t), 1 - smoothstep(b - f, b, t)));

  function applyOverlays(): void {
    if (!shot) return;
    const t = shotTime;
    // edited typography (a soft scrim keeps the top text readable over bright close-ups)
    let scrim = 0;
    for (const k of Object.keys(layer.edit)) {
      const item = shot.text?.find((x) => x.slot === k && t >= x.from - 0.01 && t <= x.to + 0.01);
      const node = layer.edit[k];
      if (item) {
        setRich(node, item.text);
        const o = item.from <= 0 ? 1 - smoothstep(item.to - (item.fade ?? 0.45), item.to, t) : fade(t, item.from, item.to, item.fade ?? 0.45);
        node.style.opacity = String(o);
        node.style.transform = `translateY(${(1 - o) * 14}px)`;
        node.style.filter = o < 1 ? `blur(${(1 - o) * 6}px)` : 'none';
        if (k === 'hook' || k === 'mid') scrim = Math.max(scrim, o * (shot.scrim?.(t) ?? 1));
      } else node.style.opacity = '0';
    }
    layer.scrim.style.opacity = String(scrim);
    // discovered phrase (part of the experience: shown in clean and edited)
    const pa = t - phraseAt;
    const po = shot.phrases === false ? 0 : clamp(Math.min(pa / 0.3, (2.4 - pa) / 0.5));
    layer.phrase.textContent = phraseText;
    layer.phrase.style.opacity = String(Math.max(0, po));
    const half = layer.phrase.offsetWidth / 2 + 48;
    const px = Math.min(Math.max(phraseX, half), innerWidth - half);
    layer.phrase.style.transform = `translate(${px}px, ${Math.max(phraseY - 90, 160)}px) translate(-50%, ${(1 - Math.max(0, po)) * 8}px)`;
    // tap ripple on the cursor
    const tapAt = Number(layer.cursor.dataset.tapAt ?? -10);
    layer.cursor.style.setProperty('--tap', String(clamp((t - tapAt) / 0.8)));
    // finale (experience content)
    const fin = shot.finale;
    if (fin) {
      const o = fade(t, fin.from, fin.to ?? 999, 0.8);
      layer.finaleLine.textContent = finalLine(gift);
      const bits: string[] = [];
      if (gift) {
        bits.push(`for ${gift.to}`);
        if (gift.from) bits.push(`from ${gift.from}`);
        if (gift.date) bits.push(prettyDate(gift.date));
      }
      layer.finaleFor.textContent = bits.join(' · ');
      layer.finaleNote.textContent = gift?.msg ? `“${gift.msg}”` : '';
      layer.finaleSub.textContent = fin.sub === false ? '' : 'some feelings can only be coded.';
      (layer.finaleFor.parentElement as HTMLElement).style.opacity = String(o);
      (layer.finaleFor.parentElement as HTMLElement).style.transform = `translateY(${(1 - o) * 12}px)`;
    } else (layer.finaleFor.parentElement as HTMLElement).style.opacity = '0';
    // white flash for cuts
    const fl = shot.flash?.reduce((m, f) => Math.max(m, Math.exp(-Math.pow((t - f) / 0.12, 2))), 0) ?? 0;
    layer.flash.style.opacity = String(fl * 0.55);
    shot.overlay?.(ctx, t);
  }

  const api = {
    list: () => Object.keys(SHOTS),
    /** Prepare a shot. Returns its duration and frame rate. */
    load(name: string, opts: { fps?: number } = {}) {
      shot = SHOTS[name];
      if (!shot) throw new Error(`unknown shot ${name}`);
      fps = opts.fps ?? 60;
      fired.clear();
      phraseAt = -10;
      gift = null;
      applyGift(null);
      exp.poseOverride = null;
      exp.cameraOverride = null;
      exp.capturePick = false;
      exp.words.uniforms.uXray.value = 0;
      exp.words.geometry.instanceCount = exp.data.count;
      (exp.words.uniforms.uDof.value as THREE.Vector2).set(0, 0);
      exp.resetView();
      exp.resize();
      layer.cursor.style.opacity = '0';
      layer.code.style.opacity = '0';
      layer.stat.style.opacity = '0';
      shot.setup(ctx);
      startTime = exp.time;
      shotTime = 0;
      exp.cameraOverride = (cam) => {
        if (!shot?.camera) return;
        const c = cameraAt(shot.camera, shotTime);
        cam.position.copy(c.p);
        cam.fov = c.fov;
        cam.updateProjectionMatrix();
        cam.lookAt(c.l);
      };
      // warm up one frame so the first captured frame is complete
      shot.update?.(ctx, 0);
      exp.step(0);
      applyOverlays();
      return { duration: shot.duration, fps, cover: shot.cover ?? shot.duration * 0.6 };
    },
    /** Advance to frame i and render it. */
    frame(i: number) {
      if (!shot) throw new Error('no shot loaded');
      const target = i / fps;
      const dt = 1 / fps;
      while (shotTime < target - 1e-6) {
        shotTime = Math.min(target, shotTime + dt);
        shot.update?.(ctx, shotTime);
        exp.step(dt);
      }
      if (i === 0) exp.step(0);
      applyOverlays();
      return { t: shotTime, chapter: exp.chapter, simTime: exp.time - startTime };
    },
    setEdited(on: boolean) {
      document.body.classList.toggle('cap-edited', on);
    },
    info: () => exp.info(),
  };
  (window as unknown as Record<string, unknown>).__capture = api;
}
