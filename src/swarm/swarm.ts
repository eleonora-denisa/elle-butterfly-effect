import * as THREE from 'three';
import { MiniButterflies } from './minis';
import { MAX_MINIS, flapLocal, heartPoint } from '../butterfly/geometry';
import { mulberry32 } from '../util/random';
import { clamp, smoothstep } from '../util/math';

export type SwarmMode = 'hidden' | 'intro' | 'pinned' | 'swarm' | 'heart' | 'return';

/**
 * Deterministic swarm simulation. It is stepped with the same dt in real time and in capture mode,
 * so scripted renders are repeatable. Positions are mirrored into a float texture that the word
 * shader reads, which is how the words follow their butterfly.
 */
export class Swarm {
  readonly minis = new MiniButterflies(MAX_MINIS);
  readonly texture: THREE.DataTexture;
  private texData: Float32Array;
  readonly vel = new Float32Array(MAX_MINIS * 3);
  readonly home = new Float32Array(MAX_MINIS * 3);
  readonly homeRegion = new Uint8Array(MAX_MINIS);
  private homeDelay = new Float32Array(MAX_MINIS);
  private heartTarget = new Float32Array(MAX_MINIS * 3);
  private heartNormal = new Float32Array(MAX_MINIS * 3);
  private heartDelay = new Float32Array(MAX_MINIS);
  private orbit = new Float32Array(MAX_MINIS);
  private seeds = new Float32Array(MAX_MINIS * 4);
  mode: SwarmMode = 'hidden';
  count = MAX_MINIS;
  modeTime = 0;
  bounds = new THREE.Vector3(4, 4, 2);
  pointer = new THREE.Vector3(99, 99, 0);
  pointerActive = 0;
  reduced = false;
  /** intro butterfly flies into the body while the words assemble */
  introExit = false;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();

  constructor() {
    this.texData = new Float32Array(MAX_MINIS * 2 * 4);
    this.texture = new THREE.DataTexture(this.texData, MAX_MINIS, 2, THREE.RGBAFormat, THREE.FloatType);
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.needsUpdate = true;
    const rng = mulberry32(4242);
    for (let i = 0; i < MAX_MINIS * 4; i++) this.seeds[i] = rng();
    // heart perches: farthest-point spread over the visible (front) surface
    const cand: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
    for (let i = 0; i < 2400; i++) {
      const h = heartPoint(rng, 2.12);
      if (h.n.z > 0.05) cand.push(h);
    }
    const chosen: number[] = [0];
    const dist = new Float32Array(cand.length).fill(Infinity);
    while (chosen.length < MAX_MINIS) {
      const last = cand[chosen[chosen.length - 1]].p;
      let best = 0, bestD = -1;
      for (let j = 0; j < cand.length; j++) {
        const d = cand[j].p.distanceToSquared(last);
        if (d < dist[j]) dist[j] = d;
        if (dist[j] > bestD) { bestD = dist[j]; best = j; }
      }
      chosen.push(best);
    }
    chosen.forEach((c, m) => {
      this.heartTarget.set([cand[c].p.x, cand[c].p.y, cand[c].p.z + 0.05], m * 3);
      this.heartNormal.set([cand[c].n.x, cand[c].n.y, cand[c].n.z], m * 3);
      this.heartDelay[m] = this.seeds[m * 4 + 1] * 0.9;
    });
    for (let m = 0; m < MAX_MINIS; m++) {
      const s = this.seeds[m * 4];
      const c = new THREE.Color().setHSL(0.9 + (s - 0.5) * 0.12, 0.85, 0.75 + this.seeds[m * 4 + 2] * 0.15);
      this.minis.color.set([c.r * 1.1, c.g * 1.1, c.b * 1.1], m * 3);
      this.minis.params[m * 4 + 2] = s * 6.28;
      this.minis.params[m * 4 + 3] = 13 + this.seeds[m * 4 + 3] * 7;
      this.orbit[m] = 0.7 + this.seeds[m * 4 + 2] * 0.6;
    }
  }

  setHomes(home: Float32Array, region: Uint8Array): void {
    this.home.set(home);
    this.homeRegion.set(region);
    for (let m = 0; m < MAX_MINIS; m++) {
      const r = Math.hypot(home[m * 3], home[m * 3 + 1] * 0.8);
      this.homeDelay[m] = clamp(r / 3.6) * 0.55 + this.seeds[m * 4 + 2] * 0.12;
    }
  }

  setMode(mode: SwarmMode): void {
    this.mode = mode;
    this.modeTime = 0;
  }

  /** Current world position of a mini's home spot on the (flapping) wing. */
  homeWorld(m: number, model: THREE.Matrix4, fore: [number, number], hind: [number, number], out: THREE.Vector3): THREE.Vector3 {
    flapLocal(out, this.home[m * 3], this.home[m * 3 + 1], this.home[m * 3 + 2], this.homeRegion[m], fore, hind);
    return out.applyMatrix4(model);
  }

  /** Snap every mini to its home on the wing (start of the butterfly effect). */
  pinAll(model: THREE.Matrix4, fore: [number, number], hind: [number, number]): void {
    const p = this.minis.pos;
    for (let m = 0; m < MAX_MINIS; m++) {
      this.homeWorld(m, model, fore, hind, this.tmp);
      p.set([this.tmp.x, this.tmp.y, this.tmp.z], m * 3);
      this.vel.fill(0, m * 3, m * 3 + 3);
      this.minis.params[m * 4] = 0;
    }
  }

  update(dt: number, t: number, dissolve: number, beat: number, model: THREE.Matrix4, fore: [number, number], hind: [number, number]): void {
    this.modeTime += dt;
    const P = this.minis.pos, V = this.vel, F = this.minis.fwd, U = this.minis.up, Q = this.minis.params;
    const speedMul = this.reduced ? 0.45 : 1;
    const bx = this.bounds.x, by = this.bounds.y, bz = this.bounds.z;
    const camDir = this.tmp2.set(0, 0, 1);

    for (let m = 0; m < MAX_MINIS; m++) {
      const i3 = m * 3;
      const active = m < this.count;
      let px = P[i3], py = P[i3 + 1], pz = P[i3 + 2];
      let vx = V[i3], vy = V[i3 + 1], vz = V[i3 + 2];
      let alpha = Q[m * 4];
      let scale = 0.13 + this.seeds[m * 4 + 3] * 0.07;
      let fx = vx, fy = vy, fz = vz;
      let ux = 0, uy = 0.45, uz = 0.89;
      const s0 = this.seeds[m * 4], s1 = this.seeds[m * 4 + 1];

      if (!active || this.mode === 'hidden') {
        alpha = 0;
      } else if (this.mode === 'intro') {
        if (m === 0) {
          const tt = this.modeTime;
          let tx = Math.sin(tt * 0.5) * 0.55 + (this.pointer.x < 50 ? this.pointer.x * 0.15 : 0);
          let ty = Math.sin(tt * 0.8) * 0.28 + 0.1 + (this.pointer.y < 50 ? this.pointer.y * 0.1 : 0);
          let tz = Math.cos(tt * 0.4) * 0.3 + 1.2;
          if (this.introExit) {
            this.tmp.set(0, 0.2, 0).applyMatrix4(model);
            tx = this.tmp.x; ty = this.tmp.y; tz = this.tmp.z;
          }
          vx += ((tx - px) * 2.2 - vx * 1.8) * dt;
          vy += ((ty - py) * 2.2 - vy * 1.8) * dt;
          vz += ((tz - pz) * 2.2 - vz * 1.8) * dt;
          alpha = this.introExit ? Math.max(0, alpha - dt * 0.55) : Math.min(1, alpha + dt * 0.7);
          scale = 0.3;
          fx = vx * 0.3; fy = 1; fz = vz * 0.2;
        } else alpha = 0;
      } else if (this.mode === 'pinned') {
        // used during the dissolve: each mini waits on the wing until its words let go
        const awake = clamp((dissolve * 1.6 - this.homeDelay[m]) / 0.6);
        this.homeWorld(m, model, fore, hind, this.tmp);
        const launch = smoothstep(0.15, 1, awake);
        if (launch <= 0) {
          px = this.tmp.x; py = this.tmp.y; pz = this.tmp.z;
          vx = vy = vz = 0;
        } else {
          // burst outward from the body, then join the flow
          const ox = px, oy = py - 0.1, oz = pz + 0.6;
          const ol = Math.hypot(ox, oy, oz) || 1;
          const burst = (1 - launch) * 3.2 * speedMul;
          const fl = this.flow(px, py, pz, t, m);
          vx += ((ox / ol) * burst + fl[0] - vx) * 2.5 * dt * launch;
          vy += ((oy / ol) * burst + fl[1] - vy) * 2.5 * dt * launch;
          vz += ((oz / ol) * burst + fl[2] - vz) * 2.5 * dt * launch;
        }
        alpha = smoothstep(0.25, 0.85, awake);
        scale *= 0.6 + 0.4 * alpha;
      } else if (this.mode === 'swarm') {
        const fl = this.flow(px, py, pz, t, m);
        // every butterfly has its own slowly wandering spot in the frame, so the swarm fills the space
        const s2 = this.seeds[m * 4 + 2], s3 = this.seeds[m * 4 + 3];
        const ax0 = (Math.sin(t * (0.11 + s0 * 0.1) + s1 * 6.28) * 0.85) * bx;
        const ay0 = (Math.sin(t * (0.09 + s2 * 0.1) + s3 * 6.28) * 0.8) * by;
        const az0 = Math.sin(t * 0.13 + s0 * 9) * bz * 0.6;
        let ax = (fl[0] * 0.6 + (ax0 - px) * 0.55 - vx) * 1.6;
        let ay = (fl[1] * 0.6 + (ay0 - py) * 0.55 - vy) * 1.6;
        let az = (fl[2] * 0.6 + (az0 - pz) * 0.55 - vz) * 1.6;
        // soft ellipsoid bounds
        const ex = px / bx, ey = py / by, ez = pz / bz;
        const out = Math.sqrt(ex * ex + ey * ey + ez * ez);
        if (out > 0.82) {
          const k = (out - 0.82) * 6;
          ax -= ex * k * 2; ay -= ey * k * 2; az -= ez * k * 2;
        }
        // presence: butterflies swirl around the cursor instead of fleeing from it
        if (this.pointerActive > 0) {
          const dx = px - this.pointer.x, dy = py - this.pointer.y, dz = pz - this.pointer.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          const fall = Math.exp(-d2 / 1.4) * this.pointerActive;
          ax += (-dy * 2.4 + dx * 1.4) * fall;
          ay += (dx * 2.4 + dy * 1.4) * fall;
          az += dz * 0.8 * fall;
        }
        vx += ax * dt; vy += ay * dt; vz += az * dt;
        alpha = Math.min(1, alpha + dt * 1.5);
      } else if (this.mode === 'heart' || this.mode === 'return') {
        let tx: number, ty: number, tz: number, delay: number;
        if (this.mode === 'heart') {
          const k = 1 + beat * 0.055;
          tx = this.heartTarget[i3] * k; ty = this.heartTarget[i3 + 1] * k; tz = this.heartTarget[i3 + 2] * k;
          delay = this.heartDelay[m];
        } else {
          this.homeWorld(m, model, fore, hind, this.tmp);
          tx = this.tmp.x; ty = this.tmp.y; tz = this.tmp.z;
          delay = this.seeds[m * 4 + 2] * 0.5;
        }
        const go = smoothstep(delay, delay + 0.8, this.modeTime);
        const fl = this.flow(px, py, pz, t, m);
        const kS = 7.5 * go, kD = 2 * Math.sqrt(kS + 0.01) + 1.2 * (1 - go);
        const ax = (tx - px) * kS - vx * kD + fl[0] * (1 - go) * 1.2;
        const ay = (ty - py) * kS - vy * kD + fl[1] * (1 - go) * 1.2;
        const az = (tz - pz) * kS - vz * kD + fl[2] * (1 - go) * 1.2;
        vx += ax * dt; vy += ay * dt; vz += az * dt;
        const arrived = smoothstep(0.6, 0.05, Math.hypot(tx - px, ty - py, tz - pz)) * go;
        if (this.mode === 'heart') {
          const nx = this.heartNormal[i3], ny = this.heartNormal[i3 + 1], nz = this.heartNormal[i3 + 2];
          // perched: head points up along the surface, back faces outwards
          const upx = -nx * ny, upy = 1 - ny * ny, upz = -nz * ny;
          fx = fx * (1 - arrived) + upx * arrived * 2;
          fy = fy * (1 - arrived) + upy * arrived * 2;
          fz = fz * (1 - arrived) + upz * arrived * 2;
          ux = ux * (1 - arrived) + nx * arrived;
          uy = uy * (1 - arrived) + ny * arrived;
          uz = uz * (1 - arrived) + nz * arrived;
          alpha = Math.min(1, alpha + dt);
          scale *= 1 - 0.2 * arrived;
        } else {
          alpha = Math.max(0, alpha - dt * 0.35 * arrived);
        }
      }

      // integrate
      const sp = Math.hypot(vx, vy, vz);
      const maxSp = 3.2 * speedMul;
      if (sp > maxSp) { vx *= maxSp / sp; vy *= maxSp / sp; vz *= maxSp / sp; }
      if (this.mode !== 'pinned' || Q[m * 4] > 0 || alpha > 0) {
        px += vx * dt; py += vy * dt; pz += vz * dt;
      }
      P[i3] = px; P[i3 + 1] = py; P[i3 + 2] = pz;
      V[i3] = vx; V[i3 + 1] = vy; V[i3 + 2] = vz;

      // heading: forward follows velocity (with a gentle upward bias), back tilts toward the camera
      let fl2 = Math.hypot(fx, fy, fz);
      if (fl2 < 1e-3) { fx = 0; fy = 1; fz = 0; fl2 = 1; }
      fx /= fl2; fy /= fl2; fz /= fl2;
      // orthogonalize up against forward
      const dot = ux * fx + uy * fy + uz * fz;
      ux -= fx * dot; uy -= fy * dot; uz -= fz * dot;
      let ul = Math.hypot(ux, uy, uz);
      if (ul < 1e-3) { ux = camDir.x; uy = camDir.y; uz = camDir.z; ul = 1; }
      F[i3] = fx; F[i3 + 1] = fy; F[i3 + 2] = fz;
      U[i3] = ux / ul; U[i3 + 1] = uy / ul; U[i3 + 2] = uz / ul;
      Q[m * 4] = alpha;
      Q[m * 4 + 1] = scale;
      void s0; void s1;

      // mirror into the texture the word shader reads
      const o = m * 4, o2 = (MAX_MINIS + m) * 4;
      this.texData[o] = px; this.texData[o + 1] = py; this.texData[o + 2] = pz; this.texData[o + 3] = alpha;
      this.texData[o2] = vx; this.texData[o2 + 1] = vy; this.texData[o2 + 2] = vz;
      this.texData[o2 + 3] = this.orbit[m] * (this.mode === 'heart' ? 0.4 : 1);
    }
    this.minis.material.uniforms.uTime.value = t;
    this.minis.material.uniforms.uFlapAmp.value = this.reduced ? 0.45 : 1;
    this.minis.commit();
    this.texture.needsUpdate = true;
  }

  /** Smooth divergence-light flow field so the swarm drifts in ribbons, not noise. */
  private flowOut: [number, number, number] = [0, 0, 0];
  private flow(x: number, y: number, z: number, t: number, m: number): [number, number, number] {
    const s = this.seeds[m * 4 + 1] * 6.28;
    const k = 0.55;
    const cx = Math.sin(t * 0.21) * 1.3, cy = Math.cos(t * 0.17) * 0.9;
    const o = this.flowOut;
    o[0] = Math.sin(y * k + t * 0.4 + s * 0.3) * 1.1 + Math.cos(z * k * 1.3 + t * 0.3) * 0.6 + (cx - x) * 0.18;
    o[1] = Math.sin(z * k + t * 0.33 + s * 0.2) * 0.9 + Math.cos(x * k * 1.1 - t * 0.25) * 0.7 + (cy - y) * 0.18 + 0.15;
    o[2] = Math.sin(x * k + t * 0.29) * 0.7 + Math.cos(y * k * 0.9 + t * 0.35 + s) * 0.5 - z * 0.25;
    const mul = this.reduced ? 0.45 : 1;
    o[0] *= mul; o[1] *= mul; o[2] *= mul;
    return o;
  }

  dispose(): void {
    this.minis.dispose();
    this.texture.dispose();
  }
}
