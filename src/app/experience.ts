import * as THREE from 'three';
import { buildButterfly, assignSwarm, flapLocal, Region, MAX_MINIS, type ButterflyData } from '../butterfly/geometry';
import { buildAtlas, type PhraseAtlas } from '../butterfly/atlas';
import { Words } from '../butterfly/words';
import { phrasePool, type Mood } from '../butterfly/phrases';
import { Swarm } from '../swarm/swarm';
import { Stardust, Trail } from '../fx/stardust';
import { Backdrop, Post } from '../fx/backdrop';
import { Constellation } from '../fx/constellation';
import { mulberry32 } from '../util/random';
import { clamp, damp, heartbeat, lerp, smoothstep } from '../util/math';
import { Tweens } from './tweens';

export type Chapter = 'intro' | 'assemble' | 'explore' | 'release' | 'swarm' | 'heart' | 'return' | 'fadeout';
export type Quality = 'high' | 'medium' | 'low';

export interface ExperienceEvents {
  chapter: (c: Chapter) => void;
  phrase: (text: string | null, x: number, y: number, source: 'hover' | 'tap' | 'key') => void;
  bodyHover: (over: boolean) => void;
  heartbeat: (on: boolean) => void;
  secret: () => void;
  quality: (q: Quality) => void;
  ripple: () => void;
  release: () => void;
  beat: () => void;
}

export interface ExperienceOptions {
  quality: Quality;
  autoQuality: boolean;
  reduced: boolean;
  manual?: boolean; // capture mode: no RAF, the caller steps time
  preserveDrawingBuffer?: boolean;
}

const QUALITY = {
  high: { dpr: 2, bloom: true, minis: 300, dust: 1400 },
  medium: { dpr: 1.5, bloom: true, minis: 200, dust: 900 },
  low: { dpr: 1, bloom: false, minis: 120, dust: 500 },
} as const;

const MOOD_TINT: Record<Mood, [number, number, number]> = {
  first: [1.05, 1.0, 1.08],
  falling: [1.1, 0.9, 0.98],
  still: [1, 1, 1],
  missing: [0.88, 0.95, 1.16],
  forever: [1.06, 1.02, 0.98],
};

/** Butterfly local → model: the butterfly's visual centre sits at the world origin. */
const BODY_OFFSET_Y = 0.14;

export class Experience {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  readonly data: ButterflyData;
  atlas: PhraseAtlas;
  readonly words: Words;
  readonly swarm = new Swarm();
  readonly trail = new Trail();
  readonly backdrop = new Backdrop();
  readonly constellation = new Constellation();
  stardust: Stardust;
  readonly post: Post;
  readonly tweens = new Tweens();

  chapter: Chapter = 'intro';
  chapterTime = 0;
  time = 0;
  quality: Quality;
  reduced: boolean;
  heartbeatMode = false;
  mood: Mood | null = null;
  personal: string[] = [];

  // animated state
  readonly v = { assemble: 0, dissolve: 0, heart: 0, opacity: 1, flapAmp: 0.25, pulseR: -5, pulseI: 0, introLight: 1 };
  readonly fore: [number, number] = [0.2, 0.2];
  readonly hind: [number, number] = [0.2, 0.2];
  private flapPhase = 0;
  readonly model = new THREE.Matrix4();
  private modelInv = new THREE.Matrix4();

  // view + input
  yaw = 0;
  pitch = 0;
  private yawVel = 0;
  private pitchVel = 0;
  zoom = 1;
  private zoomTarget = 1;
  readonly target = new THREE.Vector2(0, 0);
  private targetGoal = new THREE.Vector2(0, 0);
  fitDistance = 14;
  readonly pointerNdc = new THREE.Vector2(0, 0);
  pointerInside = false;
  private pointerPresence = 0;
  private pointerLocal = new THREE.Vector3(99, 99, 0);
  private pointerWorld = new THREE.Vector3();
  private dragging = false;
  private hoverBody = false;
  private highlight = -1;
  private pickTimer = 0;
  private rippleIndex = 0;
  private lastBeat = 0;
  /** capture mode: the script owns the camera */
  cameraOverride: ((cam: THREE.PerspectiveCamera, t: number) => void) | null = null;
  /** capture mode: the script owns the butterfly orientation */
  poseOverride: { yaw: number; pitch: number; roll: number } | null = null;
  autoOrbit = 0;

  private listeners: Partial<{ [K in keyof ExperienceEvents]: ExperienceEvents[K][] }> = {};
  private raf = 0;
  private lastFrame = 0;
  private fpsSamples: number[] = [];
  private lowFpsTime = 0;
  fps = 60;
  private width = 1;
  private height = 1;
  private disposed = false;
  private rng = mulberry32(31);

  constructor(readonly canvas: HTMLCanvasElement, readonly opts: ExperienceOptions) {
    this.quality = opts.quality;
    this.reduced = opts.reduced;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: !!opts.preserveDrawingBuffer,
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0x050306, 1);
    this.renderer.info.autoReset = false; // count every pass of a frame, not just the last one

    this.data = buildButterfly();
    this.atlas = buildAtlas();
    this.words = new Words(this.data, this.atlas, this.swarm.texture);
    this.words.assignPhrases(this.atlas, phrasePool(null), mulberry32(11));
    this.applyMiniCount(QUALITY[this.quality].minis);
    this.words.uniforms.uReduced.value = this.reduced ? 1 : 0;
    this.swarm.reduced = this.reduced;

    this.stardust = new Stardust(QUALITY[this.quality].dust);
    this.scene.add(this.backdrop.mesh, this.stardust.points, this.constellation.group, this.words.mesh, this.swarm.minis.mesh, this.trail.points);
    this.backdrop.mesh.renderOrder = -10;
    this.stardust.points.renderOrder = -5;
    this.constellation.group.renderOrder = -4;
    this.words.mesh.renderOrder = 1;
    this.swarm.minis.mesh.renderOrder = 2;
    this.trail.points.renderOrder = 3;

    this.post = new Post(this.renderer, this.scene, this.camera, 2, 2);
    this.resize();
    this.applyQuality(this.quality, false);
    this.setChapter('intro');
    this.swarm.setMode('intro');
    this.swarm.minis.pos.set([0, 0, 1.2], 0);
  }

  // ── events ────────────────────────────────────────────
  on<K extends keyof ExperienceEvents>(name: K, fn: ExperienceEvents[K]): void {
    (this.listeners[name] ??= [] as never[]).push(fn as never);
  }
  private emit<K extends keyof ExperienceEvents>(name: K, ...args: Parameters<ExperienceEvents[K]>): void {
    for (const fn of this.listeners[name] ?? []) (fn as (...a: unknown[]) => void)(...args);
  }

  private setChapter(c: Chapter): void {
    this.chapter = c;
    this.chapterTime = 0;
    this.emit('chapter', c);
  }

  // ── quality ───────────────────────────────────────────
  private applyMiniCount(n: number): void {
    const { mini, home, homeRegion } = assignSwarm(this.data, n);
    this.words.setMiniAssignment(mini);
    this.swarm.setHomes(home, homeRegion);
    this.swarm.count = n;
  }

  applyQuality(q: Quality, announce = true): void {
    const prev = this.quality;
    this.quality = q;
    const cfg = QUALITY[q];
    this.post.setBloom(cfg.bloom, 1.0);
    const busy = this.chapter === 'release' || this.chapter === 'swarm' || this.chapter === 'heart' || this.chapter === 'return';
    if (!busy && cfg.minis !== this.swarm.count) this.applyMiniCount(cfg.minis);
    if (prev !== q) {
      this.scene.remove(this.stardust.points);
      this.stardust.dispose();
      this.stardust = new Stardust(cfg.dust);
      this.stardust.points.renderOrder = -5;
      this.scene.add(this.stardust.points);
    }
    this.resize();
    if (announce) this.emit('quality', q);
  }

  get pixelRatio(): number {
    return Math.min(window.devicePixelRatio || 1, QUALITY[this.quality].dpr);
  }

  resize(w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight): void {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    const pr = this.pixelRatio;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.width, this.height, false);
    this.post.setSize(this.width, this.height, pr);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    const tanH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const halfW = 3.8, halfH = 2.95;
    const portrait = this.camera.aspect < 0.8;
    const margin = portrait ? 1.12 : 1.34;
    this.fitDistance = Math.max(halfH / tanH, halfW / (tanH * this.camera.aspect)) * margin;
    const viewH = tanH * this.fitDistance;
    this.swarm.bounds.set(viewH * this.camera.aspect * 0.98, viewH * 0.92, 2.6);
    this.stardust.material.uniforms.uPixel.value = pr * Math.min(this.height, 1400) / 900;
    this.trail.material.uniforms.uPixel.value = pr * Math.min(this.height, 1400) / 900;
    this.backdrop.uniforms.uAspect.value = this.camera.aspect;
  }

  // ── story controls ────────────────────────────────────
  /** Chapter I → II: the words start falling into place. */
  begin(fast = false): void {
    if (this.chapter !== 'intro') return;
    this.setChapter('assemble');
    this.swarm.introExit = true;
    const d = fast ? 1.6 : this.reduced ? 3.2 : 6.2;
    this.tweens.to(this.v, 'assemble', 1, d, 'linear', () => this.finishAssembly());
    this.tweens.to(this.v, 'flapAmp', 0.3, d * 0.6, 'inOut');
  }

  private finishAssembly(): void {
    this.swarm.setMode('hidden');
    this.swarm.introExit = false;
    this.v.pulseR = 0;
    this.v.pulseI = this.reduced ? 0.35 : 1.1;
    this.tweens.to(this.v, 'pulseR', 6, this.reduced ? 1.2 : 1.8, 'out');
    this.tweens.to(this.v, 'pulseI', 0, this.reduced ? 1.2 : 1.8, 'in');
    this.tweens.to(this.v, 'flapAmp', 1, 2.4, 'inOut');
    this.setChapter('explore');
  }

  skipIntro(): void {
    if (this.chapter === 'intro') this.begin(true);
  }

  /** Chapter IV: the butterfly lets go. */
  release(duration = this.reduced ? 2.4 : 3.4): void {
    if (this.chapter !== 'explore') return;
    this.setHighlight(-1);
    this.updateModel();
    this.swarm.pinAll(this.model, this.fore, this.hind);
    this.swarm.setMode('pinned');
    this.setChapter('release');
    this.emit('release');
    this.tweens.to(this.v, 'dissolve', 1, duration, 'linear', () => {
      this.swarm.setMode('swarm');
      this.setChapter('swarm');
    });
  }

  /** Chapter V: they gather into a heart. */
  gatherHeart(duration = this.reduced ? 2.4 : 3.6): void {
    if (this.chapter !== 'swarm') return;
    this.swarm.setMode('heart');
    this.setChapter('heart');
    this.tweens.to(this.v, 'heart', 1, duration, 'linear');
  }

  /** From the heart back to the butterfly, without a reload or a reset. */
  reform(speed = 1): void {
    if (this.chapter !== 'heart' && this.chapter !== 'swarm') return;
    this.setChapter('return');
    this.swarm.setMode('return');
    this.tweens.to(this.v, 'heart', 0, 2.4 / speed, 'inOut');
    this.tweens.to(this.v, 'dissolve', 0, 2.6 / speed, 'linear', () => {
      this.swarm.setMode('hidden');
      this.setChapter('explore');
    }, 1.9 / speed);
  }

  /** Capture scripts: jump straight to the finished, flapping butterfly. */
  setFormed(): void {
    this.tweens.clear();
    Object.assign(this.v, { assemble: 1, dissolve: 0, heart: 0, opacity: 1, flapAmp: 1, pulseI: 0, pulseR: -5 });
    this.swarm.setMode('hidden');
    this.swarm.introExit = false;
    this.swarm.minis.params.fill(0);
    this.setChapter('explore');
  }

  /** Capture scripts: start the assembly from the very beginning without the intro butterfly. */
  setAssembling(duration = 6.2, from = 0): void {
    this.tweens.clear();
    Object.assign(this.v, { assemble: from, dissolve: 0, heart: 0, opacity: 1, flapAmp: 0.25, pulseI: 0, pulseR: -5 });
    this.swarm.setMode('hidden');
    this.swarm.minis.params.fill(0);
    this.setChapter('assemble');
    this.tweens.to(this.v, 'assemble', 1, duration * (1 - from), 'linear', () => this.finishAssembly());
    this.tweens.to(this.v, 'flapAmp', 0.3, duration * 0.6, 'inOut');
  }
  capturePick = false;

  /** The whole story again, from the first feeling. */
  replay(): void {
    if (this.chapter === 'fadeout') return;
    this.setHighlight(-1);
    this.setChapter('fadeout');
    this.tweens.clear();
    this.tweens.to(this.v, 'opacity', 0, 1.1, 'inOut', () => {
      Object.assign(this.v, { assemble: 0, dissolve: 0, heart: 0, flapAmp: 0.25, pulseI: 0, pulseR: -5 });
      this.v.opacity = 1;
      this.swarm.minis.params.fill(0);
      this.swarm.setMode('intro');
      this.swarm.introExit = false;
      this.swarm.minis.pos.set([0, -0.4, 1.0], 0);
      this.swarm.vel.fill(0);
      this.yaw = this.pitch = 0;
      this.zoomTarget = 1;
      this.targetGoal.set(0, 0);
      this.heartbeatMode = false;
      this.emit('heartbeat', false);
      this.setChapter('intro');
    });
  }

  toggleHeartbeat(force?: boolean): void {
    this.heartbeatMode = force ?? !this.heartbeatMode;
    this.emit('heartbeat', this.heartbeatMode);
  }

  secret(): void {
    const tanH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const viewH = tanH * this.fitDistance;
    const portrait = this.camera.aspect < 0.8;
    const c = portrait
      ? new THREE.Vector3(0, viewH * 0.55, -2)
      : new THREE.Vector3(viewH * this.camera.aspect * 0.62, viewH * 0.5, -2);
    this.constellation.trigger(this.time, c, portrait ? 0.9 : 1.15);
    this.emit('secret');
  }

  // ── personalization ───────────────────────────────────
  setPersonal(phrases: string[], mood: Mood | null): void {
    this.personal = phrases.filter(Boolean).slice(0, 4);
    this.mood = mood;
    this.atlas = buildAtlas(this.personal, this.atlas);
    this.words.assignPhrases(this.atlas, phrasePool(mood), mulberry32(11));
    const tint = mood ? MOOD_TINT[mood] : [1, 1, 1];
    (this.words.uniforms.uTint.value as THREE.Vector3).set(tint[0], tint[1], tint[2]);
  }

  // ── input ─────────────────────────────────────────────
  setPointer(clientX: number, clientY: number, inside = true): void {
    const r = this.canvas.getBoundingClientRect();
    this.pointerNdc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.pointerInside = inside;
  }
  pointerLeave(): void {
    this.pointerInside = false;
    this.trail.break();
    // a finger lifting after a tap must not hide the phrase it just revealed: the UI fades it out
    if (this.highlightSource !== 'tap' && this.highlightSource !== 'key') this.setHighlight(-1);
  }
  dragBy(dx: number, dy: number): void {
    this.dragging = true;
    this.yawVel = dx * 0.006;
    this.pitchVel = dy * 0.004;
    this.yaw += this.yawVel;
    this.pitch = clamp(this.pitch + this.pitchVel, -0.9, 0.9);
  }
  endDrag(): void {
    this.dragging = false;
  }
  rotateBy(dYaw: number, dPitch: number): void {
    this.yaw += dYaw;
    this.pitch = clamp(this.pitch + dPitch, -0.9, 0.9);
  }
  /** Zoom towards the point under the pointer (maps-style), so you can read the words up close. */
  zoomBy(factor: number, towardsPointer = true): void {
    const prev = this.zoomTarget;
    this.zoomTarget = clamp(this.zoomTarget * factor, 0.16, 1.15);
    if (towardsPointer && this.pointerInside && this.zoomTarget < prev) {
      const k = 1 - this.zoomTarget / prev;
      this.targetGoal.x = clamp(lerp(this.targetGoal.x, this.pointerWorld.x, k), -3.2, 3.2);
      this.targetGoal.y = clamp(lerp(this.targetGoal.y, this.pointerWorld.y, k), -3, 2.6);
    }
    if (this.zoomTarget > 0.85) this.targetGoal.multiplyScalar(0.5);
  }
  resetView(): void {
    this.zoomTarget = 1;
    this.targetGoal.set(0, 0);
    this.yaw = 0;
    this.pitch = 0;
  }

  /** Tap / click. Returns what was hit. */
  tap(clientX: number, clientY: number, isTouch: boolean): 'body' | 'wing' | 'none' {
    this.setPointer(clientX, clientY, true);
    if (this.chapter === 'intro') {
      this.begin();
      return 'none';
    }
    if (this.chapter === 'heart' || this.chapter === 'swarm') return 'none';
    if (this.chapter !== 'explore' && this.chapter !== 'assemble') return 'none';
    this.updateModel();
    if (this.chapter === 'explore' && this.hitBody(clientX, clientY, isTouch ? 34 : 22)) {
      this.release();
      return 'body';
    }
    const idx = this.pick(clientX, clientY, isTouch ? 46 : 30);
    if (idx >= 0) {
      this.addRipple(idx);
      this.setHighlight(idx, clientX, clientY, isTouch ? 'tap' : 'hover');
      return 'wing';
    }
    return 'none';
  }

  /** Keyboard / screen reader: surface a random readable phrase. */
  discover(): string {
    let idx = -1;
    for (let k = 0; k < 50 && idx < 0; k++) {
      const i = Math.floor(this.rng() * this.data.count);
      if (this.data.readable[i] && this.data.region[i] <= Region.RightHind) idx = i;
    }
    if (idx < 0) idx = 0;
    this.updateModel();
    const sp = this.project(idx);
    this.addRipple(idx);
    this.setHighlight(idx, sp.x, sp.y, 'key');
    return this.atlas.entries[this.words.phraseIndex[idx]].text;
  }

  private addRipple(idx: number): void {
    const r = (this.words.uniforms.uRipples.value as THREE.Vector4[])[this.rippleIndex++ % 4];
    r.set(this.data.base[idx * 3], this.data.base[idx * 3 + 1], this.time, 1);
    this.emit('ripple');
  }

  private highlightSource: 'hover' | 'tap' | 'key' = 'hover';
  private highlightAt = 0;
  private setHighlight(idx: number, x = 0, y = 0, source: 'hover' | 'tap' | 'key' = 'hover'): void {
    if (idx === this.highlight && idx >= 0) return;
    this.highlight = idx;
    this.highlightSource = source;
    this.highlightAt = this.time;
    this.words.uniforms.uHighlight.value = idx;
    if (idx < 0) this.emit('phrase', null, 0, 0, source);
    else this.emit('phrase', this.atlas.entries[this.words.phraseIndex[idx]].text, x, y, source);
  }

  private tmpV = new THREE.Vector3();
  private project(i: number): { x: number; y: number; z: number } {
    const d = this.data;
    flapLocal(this.tmpV, d.base[i * 3], d.base[i * 3 + 1], d.base[i * 3 + 2], d.region[i], this.fore, this.hind);
    this.tmpV.applyMatrix4(this.model).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + (this.tmpV.x * 0.5 + 0.5) * r.width, y: r.top + (-this.tmpV.y * 0.5 + 0.5) * r.height, z: this.tmpV.z };
  }

  /** Nearest wing word to a screen point (within radius px). Prefers the more readable words. */
  pick(clientX: number, clientY: number, radius: number): number {
    const d = this.data;
    let best = -1, bestScore = Infinity;
    const r2 = radius * radius;
    for (let i = 0; i < d.count; i++) {
      if (d.region[i] > Region.RightHind) continue;
      const p = this.project(i);
      const dx = p.x - clientX, dy = p.y - clientY;
      const dd = dx * dx + dy * dy;
      if (dd > r2) continue;
      const score = dd * (d.readable[i] ? 0.45 : 1) - p.z * 0.0;
      if (score < bestScore) { bestScore = score; best = i; }
    }
    return best;
  }

  private hitBody(clientX: number, clientY: number, radius: number): boolean {
    const a = new THREE.Vector3(0, -1.65, 0).applyMatrix4(this.model).project(this.camera);
    const b = new THREE.Vector3(0, 0.75, 0).applyMatrix4(this.model).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    const ax = r.left + (a.x * 0.5 + 0.5) * r.width, ay = r.top + (-a.y * 0.5 + 0.5) * r.height;
    const bx = r.left + (b.x * 0.5 + 0.5) * r.width, by = r.top + (-b.y * 0.5 + 0.5) * r.height;
    const vx = bx - ax, vy = by - ay;
    const t = clamp(((clientX - ax) * vx + (clientY - ay) * vy) / (vx * vx + vy * vy || 1));
    const px = ax + vx * t - clientX, py = ay + vy * t - clientY;
    const zoomBoost = 1 / Math.max(this.zoom, 0.3);
    return px * px + py * py < (radius * Math.min(zoomBoost, 2.5)) ** 2;
  }

  /** Screen position of the body centre (for capture scripts and tests). */
  bodyScreen(): { x: number; y: number } {
    this.updateModel();
    const p = new THREE.Vector3(0, -0.2, 0).applyMatrix4(this.model).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height };
  }
  /** Screen position of a local butterfly point (capture scripts). */
  localToScreen(x: number, y: number, z = 0): { x: number; y: number } {
    this.updateModel();
    const p = flapLocal(new THREE.Vector3(), x, y, z, x >= 0 ? Region.RightFore : Region.LeftFore, this.fore, this.hind);
    p.applyMatrix4(this.model).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height };
  }

  // ── simulation ────────────────────────────────────────
  private updateModel(): void {
    const t = this.time;
    const sway = this.reduced ? 0.3 : 1;
    let yaw = this.yaw + Math.sin(t * 0.31) * 0.09 * sway + this.autoOrbit;
    let pitch = this.pitch - 0.1 + Math.sin(t * 0.23) * 0.04 * sway;
    let roll = Math.sin(t * 0.27) * 0.035 * sway;
    if (this.pointerInside && !this.dragging) {
      yaw += this.pointerNdc.x * 0.14 * this.pointerPresence;
      pitch -= this.pointerNdc.y * 0.14 * this.pointerPresence;
    }
    if (this.poseOverride) ({ yaw, pitch, roll } = this.poseOverride);
    const bob = Math.sin(this.flapPhase - 0.6) * 0.05 * this.v.flapAmp * sway;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
    this.model.compose(new THREE.Vector3(0, BODY_OFFSET_Y + bob, 0), q, new THREE.Vector3(1, 1, 1));
    this.modelInv.copy(this.model).invert();
  }

  private updateFlap(dt: number): void {
    const t = this.time;
    const amp = this.v.flapAmp * (this.reduced ? 0.35 : 1);
    let a: number;
    if (this.heartbeatMode || this.chapter === 'heart') {
      const hb = heartbeat(t);
      a = 0.02 + 0.6 * hb * amp;
    } else {
      // a calm rhythm that sometimes quickens; gliding pauses keep it from feeling mechanical
      const rate = 0.42 + 0.3 * Math.max(0, Math.sin(t * 0.37)) + 0.12 * this.pointerPresence;
      this.flapPhase += dt * Math.PI * 2 * rate;
      const glide = 0.65 + 0.35 * smoothstep(-0.2, 0.6, Math.sin(t * 0.21 + 1.3));
      a = 0.1 + 0.44 * Math.sin(this.flapPhase) * amp * glide;
    }
    const asym = this.pointerInside ? this.pointerNdc.x * 0.12 * this.pointerPresence : 0;
    const hindA = 0.06 + (a - 0.1) * 0.86;
    // hind wings trail the forewings a little
    this.fore[0] = damp(this.fore[0], a - asym, 22, dt);
    this.fore[1] = damp(this.fore[1], a + asym, 22, dt);
    this.hind[0] = damp(this.hind[0], hindA - asym, 11, dt);
    this.hind[1] = damp(this.hind[1], hindA + asym, 11, dt);
  }

  private frame = 0;
  private updateCamera(dt: number): void {
    // the heart sits a little lower and further away so the final words have room above it
    const wantFrame = this.chapter === 'heart' || (this.chapter === 'swarm' && this.v.heart > 0) ? 1 : 0;
    this.frame = damp(this.frame, wantFrame, 1.6, dt);
    this.zoom = damp(this.zoom, this.zoomTarget, 6, dt);
    this.target.x = damp(this.target.x, this.targetGoal.x, 6, dt);
    this.target.y = damp(this.target.y, this.targetGoal.y, 6, dt);
    const cam = this.camera;
    if (this.cameraOverride) {
      this.cameraOverride(cam, this.time);
    } else {
      const portrait = this.camera.aspect < 0.8;
      const dist = this.fitDistance * this.zoom * (1 + this.frame * (portrait ? 0.12 : 0.16));
      const shift = this.frame * (portrait ? 0.9 : 0.95);
      cam.position.set(this.target.x, this.target.y + shift, dist);
      cam.lookAt(this.target.x, this.target.y + shift, 0);
    }
    cam.updateMatrixWorld();
    this.words.uniforms.uCamPos.value.copy(cam.position);
  }

  private updatePointer(dt: number): void {
    const want = this.pointerInside && (this.chapter === 'explore' || this.chapter === 'swarm' || this.chapter === 'intro') ? 1 : 0;
    this.pointerPresence = damp(this.pointerPresence, want, 4, dt);
    // pointer ray against the butterfly plane (local z = 0) and the world plane z = 0
    const ray = new THREE.Raycaster();
    ray.setFromCamera(this.pointerNdc, this.camera);
    const o = ray.ray.origin.clone(), d = ray.ray.direction.clone();
    if (Math.abs(d.z) > 1e-4) {
      const t = -o.z / d.z;
      this.pointerWorld.copy(o).addScaledVector(d, t);
    }
    const lo = o.clone().applyMatrix4(this.modelInv);
    const ld = d.clone().transformDirection(this.modelInv);
    if (Math.abs(ld.z) > 1e-4) {
      const t = -lo.z / ld.z;
      this.pointerLocal.copy(lo).addScaledVector(ld, t);
    }
    const strength = this.chapter === 'explore' ? this.pointerPresence * (this.dragging ? 0.3 : 1) * smoothstep(0.18, 0.7, this.zoom) : 0;
    (this.words.uniforms.uPointer.value as THREE.Vector4).set(this.pointerLocal.x, this.pointerLocal.y, 0, strength);
    this.swarm.pointer.copy(this.pointerWorld);
    this.swarm.pointerActive = this.chapter === 'swarm' ? this.pointerPresence : 0;
    if (this.pointerInside && !this.reduced && this.chapter !== 'fadeout') {
      const p = this.pointerWorld.clone();
      p.z = 1.2;
      // trail sits a little in front of the butterfly plane, along the same ray
      const t = (1.2 - o.z) / (d.z || -1);
      p.copy(o).addScaledVector(d, t);
      this.trail.emit(p, this.time);
    }
  }

  private updatePicking(dt: number): void {
    if (this.chapter !== 'explore' || !this.pointerInside || this.dragging || (this.opts.manual && !this.capturePick)) {
      if (this.hoverBody) { this.hoverBody = false; this.emit('bodyHover', false); }
      return;
    }
    this.pickTimer -= dt;
    if (this.pickTimer > 0) return;
    this.pickTimer = 0.06;
    const r = this.canvas.getBoundingClientRect();
    const cx = r.left + (this.pointerNdc.x * 0.5 + 0.5) * r.width;
    const cy = r.top + (-this.pointerNdc.y * 0.5 + 0.5) * r.height;
    const overBody = this.hitBody(cx, cy, 22);
    if (overBody !== this.hoverBody) { this.hoverBody = overBody; this.emit('bodyHover', overBody); }
    if (this.highlightSticky > 0) return;
    const idx = overBody ? -1 : this.pick(cx, cy, 26);
    if (idx >= 0) this.setHighlight(idx, cx, cy, 'hover');
    else if (this.highlight >= 0) this.setHighlight(-1);
  }
  private highlightSticky = 0;

  /** Advance the world by dt seconds and render one frame. */
  step(dt: number): void {
    if (this.disposed) return;
    this.time += dt;
    this.chapterTime += dt;
    this.tweens.update(dt);
    // a tapped word glows as long as its phrase is shown (the UI hides the label after 2.6 s)
    if (this.highlight >= 0 && this.highlightSource !== 'hover' && !this.pointerInside && this.time - this.highlightAt > 2.6) this.setHighlight(-1, 0, 0, this.highlightSource);
    this.highlightSticky = Math.max(0, this.highlightSticky - dt);

    // auto story beats
    if (this.chapter === 'intro' && this.chapterTime > 9 && !this.opts.manual) this.begin();
    if (this.chapter === 'swarm' && this.chapterTime > (this.reduced ? 3.5 : 5.5) && !this.opts.manual) this.gatherHeart();

    // drag inertia
    if (!this.dragging) {
      this.yawVel *= Math.exp(-dt * 3);
      this.yaw += this.yawVel;
      this.pitch = damp(this.pitch, 0, 0.6, dt);
    }

    this.updateFlap(dt);
    this.updateModel();
    this.updateCamera(dt);
    this.updatePointer(dt);
    this.updatePicking(dt);

    const beatOn = this.heartbeatMode || this.chapter === 'heart';
    const beat = beatOn ? heartbeat(this.time) : 0;
    if (beatOn) {
      const phase = Math.floor(this.time / 0.86);
      if (phase !== this.lastBeat) { this.lastBeat = phase; this.emit('beat'); }
    }
    this.swarm.update(dt, this.time, this.v.dissolve, beat, this.model, this.fore, this.hind);
    this.constellation.update(this.time);

    const u = this.words.uniforms;
    (u.uModel.value as THREE.Matrix4).copy(this.model);
    u.uTime.value = this.time;
    u.uAssemble.value = this.v.assemble;
    u.uDissolve.value = this.v.dissolve;
    u.uHeart.value = this.v.heart;
    u.uBeat.value = beat;
    (u.uFore.value as THREE.Vector2).set(this.fore[0], this.fore[1]);
    (u.uHind.value as THREE.Vector2).set(this.hind[0], this.hind[1]);
    const hbPulse = this.heartbeatMode && this.chapter === 'explore' ? beat * 0.45 : 0;
    (u.uPulse.value as THREE.Vector2).set(this.v.pulseR, this.v.pulseI + hbPulse * (this.v.pulseI > 0 ? 0 : 1) * 0);
    u.uOpacity.value = this.v.opacity;
    // heartbeat mode brightens the whole butterfly on each beat
    u.uWordScale.value = 1;
    this.swarm.minis.material.uniforms.uFlapAmp.value = (this.reduced ? 0.45 : 1) * (this.chapter === 'heart' ? 0.55 : 1);

    this.stardust.material.uniforms.uTime.value = this.time;
    this.stardust.material.uniforms.uOpacity.value = this.v.opacity;
    this.trail.material.uniforms.uTime.value = this.time;
    this.backdrop.uniforms.uTime.value = this.time;
    this.backdrop.uniforms.uBeat.value = beat + hbPulse;
    this.backdrop.uniforms.uGlow.value = this.chapter === 'intro' ? 0.4 : 1;
    // up close the words are big and bright: ease off bloom and gain so they stay readable
    const camZoom = this.cameraOverride ? this.camera.position.distanceTo(new THREE.Vector3(0, BODY_OFFSET_Y, 0)) / this.fitDistance : this.zoom;
    const near = smoothstep(0.03, 0.75, camZoom);
    u.uGain.value = 0.42 + 0.58 * near;
    const crowd = Math.max(this.v.dissolve, this.v.heart);
    if (QUALITY[this.quality].bloom) this.post.bloom.strength = (1.0 + beat * 0.35 + hbPulse * 0.4 + this.v.pulseI * 0.4) * (0.18 + 0.82 * near) * (1 - 0.45 * crowd);
    if (this.heartbeatMode && this.chapter === 'explore') u.uOpacity.value = this.v.opacity * (0.82 + beat * 0.35);

    this.renderer.info.reset();
    this.post.composer.render(dt);
  }

  // ── real-time loop ────────────────────────────────────
  start(): void {
    if (this.opts.manual) return;
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const raw = this.lastFrame ? (now - this.lastFrame) / 1000 : 1 / 60;
      this.lastFrame = now;
      const dt = Math.min(raw, 1 / 20);
      this.trackFps(raw);
      this.step(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private trackFps(raw: number): void {
    if (raw <= 0 || raw > 0.5) return;
    this.fpsSamples.push(1 / raw);
    if (this.fpsSamples.length > 60) this.fpsSamples.shift();
    this.fps = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
    if (!this.opts.autoQuality || document.hidden) return;
    if (this.fps < 42 && this.fpsSamples.length >= 60) {
      this.lowFpsTime += raw;
      if (this.lowFpsTime > 2.5) {
        this.lowFpsTime = 0;
        this.fpsSamples.length = 0;
        if (this.quality === 'high') this.applyQuality('medium');
        else if (this.quality === 'medium') this.applyQuality('low');
      }
    } else this.lowFpsTime = Math.max(0, this.lowFpsTime - raw);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.lastFrame = 0;
  }

  /** Snapshot for tests and the README's claims. */
  info(): Record<string, unknown> {
    return {
      instances: this.words.geometry.instanceCount,
      instanceAttributeCount: (this.words.geometry.getAttribute('aBase') as THREE.InstancedBufferAttribute).count,
      stats: this.data.stats,
      uniquePhrases: this.atlas.entries.length,
      chapter: this.chapter,
      quality: this.quality,
      minis: this.swarm.count,
      maxMinis: MAX_MINIS,
      fps: Math.round(this.fps),
      dpr: this.pixelRatio,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      assemble: this.v.assemble,
      dissolve: this.v.dissolve,
      heart: this.v.heart,
      heartbeat: this.heartbeatMode,
      personal: this.personal.length,
      mood: this.mood,
    };
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.words.dispose();
    this.swarm.dispose();
    this.trail.dispose();
    this.stardust.dispose();
    this.backdrop.dispose();
    this.constellation.dispose();
    this.atlas.texture.dispose();
    this.post.dispose();
    this.renderer.dispose();
  }
}
