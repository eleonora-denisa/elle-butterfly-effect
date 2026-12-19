import * as THREE from 'three';
import { mulberry32, range, type Rng } from '../util/random';
import { clamp } from '../util/math';

/**
 * Procedural butterfly made of text instances.
 *
 * Local space: x = wingspan (right is +x), y = body axis (head is +y), z = dorsal side (towards the
 * viewer). Wings are drawn as closed Catmull-Rom outlines relative to their hinge, filled with words
 * that flow along the veins, trace the margins and ring the eyespots. The left wing mirrors the right
 * one but picks its own phrases and seeds.
 */

export const TOTAL_INSTANCES = 12000;
export const MAX_MINIS = 300;

export enum Region {
  LeftFore = 0,
  RightFore = 1,
  LeftHind = 2,
  RightHind = 3,
  Body = 4,
  Antenna = 5,
}
export enum Kind {
  Interior = 0,
  Vein = 1,
  Margin = 2,
  Accent = 3,
  Spot = 4,
  Body = 5,
  Antenna = 6,
}
export const REGION_NAMES = ['left upper wing', 'right upper wing', 'left lower wing', 'right lower wing', 'body', 'antennae'];
export const KIND_NAMES = ['interior', 'veins', 'margins', 'accents', 'eyespots', 'body', 'antennae'];

export const HINGE_FORE = new THREE.Vector2(0.06, 0.26);
export const HINGE_HIND = new THREE.Vector2(0.06, 0.02);

type V2 = [number, number];

const FORE_CTRL: V2[] = [
  [0.0, 0.12], [0.3, 0.6], [0.9, 1.25], [1.7, 1.86], [2.55, 2.27], [3.2, 2.44], [3.56, 2.28],
  [3.64, 1.86], [3.44, 1.24], [3.02, 0.6], [2.42, 0.12], [1.62, -0.2], [0.86, -0.3], [0.3, -0.22], [0.04, -0.08],
];
const HIND_CTRL: V2[] = [
  [0.02, 0.1], [0.55, 0.32], [1.32, 0.28], [2.02, -0.02], [2.48, -0.52], [2.6, -1.12], [2.38, -1.68],
  [1.94, -2.08], [1.42, -2.3], [1.08, -2.46], [1.0, -2.82], [0.88, -2.96], [0.76, -2.84], [0.7, -2.42],
  [0.48, -1.9], [0.22, -1.2], [0.05, -0.55],
];

/** Closed centripetal-ish Catmull-Rom → dense polygon. */
function catmullClosed(ctrl: V2[], perSeg = 24): V2[] {
  const out: V2[] = [];
  const n = ctrl.length;
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

function inPoly(poly: V2[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distToPolyline(line: V2[], x: number, y: number, closed: boolean): { d: number; tx: number; ty: number } {
  let best = Infinity, btx = 1, bty = 0;
  const n = closed ? line.length : line.length - 1;
  for (let i = 0; i < n; i++) {
    const a = line[i], b = line[(i + 1) % line.length];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy || 1e-9;
    const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / len2);
    const px = a[0] + dx * t - x, py = a[1] + dy * t - y;
    const d = px * px + py * py;
    if (d < best) {
      best = d;
      const l = Math.sqrt(len2);
      btx = dx / l;
      bty = dy / l;
    }
  }
  return { d: Math.sqrt(best), tx: btx, ty: bty };
}

function polyLength(line: V2[], closed: boolean): number {
  let L = 0;
  const n = closed ? line.length : line.length - 1;
  for (let i = 0; i < n; i++) {
    const a = line[i], b = line[(i + 1) % line.length];
    L += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return L;
}

/** Point + unit tangent at arc length s along a polyline. */
function atLength(line: V2[], s: number, closed: boolean): { x: number; y: number; tx: number; ty: number } {
  const n = closed ? line.length : line.length - 1;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const a = line[i], b = line[(i + 1) % line.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (acc + l >= s || i === n - 1) {
      const t = l > 0 ? clamp((s - acc) / l) : 0;
      return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, tx: (b[0] - a[0]) / (l || 1), ty: (b[1] - a[1]) / (l || 1) };
    }
    acc += l;
  }
  return { x: line[0][0], y: line[0][1], tx: 1, ty: 0 };
}

function quadBezier(a: V2, c: V2, b: V2, steps = 28): V2[] {
  const out: V2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
  }
  return out;
}

function insetPolyline(poly: V2[], inset: number): V2[] {
  // approximate inward offset via centroid-direction shrink + normal offset
  const n = poly.length;
  const out: V2[] = [];
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const sign = area > 0 ? 1 : -1; // CCW → inward normal is left
  for (let i = 0; i < n; i++) {
    const a = poly[(i - 1 + n) % n], b = poly[(i + 1) % n];
    const tx = b[0] - a[0], ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    out.push([poly[i][0] + (-ty / l) * inset * sign, poly[i][1] + (tx / l) * inset * sign]);
  }
  return out;
}

interface WingShape {
  center: V2;
  outline: V2[];
  veins: V2[][];
  submargin: V2[];
  spots: { c: V2; r: number }[];
  maxR: number;
}

function makeWing(ctrl: V2[], center: V2, veinT: number[], bend: number, spots: { c: V2; r: number }[]): WingShape {
  const outline = catmullClosed(ctrl, 22);
  const L = polyLength(outline, true);
  const base: V2 = [0.05, 0.0];
  const veins = veinT.map((t) => {
    const end = atLength(outline, t * L, true);
    const e: V2 = [end.x, end.y];
    const mid: V2 = [(base[0] + e[0]) / 2, (base[1] + e[1]) / 2];
    const dx = e[0] - base[0], dy = e[1] - base[1];
    const len = Math.hypot(dx, dy) || 1;
    const c: V2 = [mid[0] - (dy / len) * bend * len, mid[1] + (dx / len) * bend * len];
    return quadBezier(base, c, e);
  });
  const submargin = insetPolyline(outline, 0.3);
  let maxR = 0;
  for (const [x, y] of outline) maxR = Math.max(maxR, Math.hypot(x, y));
  return { center, outline, veins, submargin, spots, maxR };
}

const FORE = makeWing(FORE_CTRL, [1.45, 0.95], [0.14, 0.24, 0.34, 0.44, 0.54, 0.64], 0.09, [
  { c: [2.85, 1.62], r: 0.2 },
  { c: [2.25, 1.02], r: 0.1 },
]);
const HIND = makeWing(HIND_CTRL, [1.12, -1.05], [0.2, 0.3, 0.4, 0.5, 0.6], -0.08, [
  { c: [1.62, -1.2], r: 0.34 },
]);
export const WING_OUTLINES = { fore: FORE.outline, hind: HIND.outline };

export interface ButterflyData {
  count: number;
  base: Float32Array; // vec3 local, before flapping
  tangent: Float32Array; // vec3
  normal: Float32Array; // vec3
  size: Float32Array; // vec2 height, aspect placeholder (aspect filled from atlas)
  region: Float32Array; // float
  kind: Float32Array; // float
  color: Float32Array; // vec3 linear
  seed: Float32Array; // vec4
  start: Float32Array; // vec3 (radius, angle, height) cylindrical start for assembly
  delay: Float32Array; // vec2 (assembly delay, dissolve delay)
  heart: Float32Array; // vec3 heart target
  phraseSlot: Uint16Array; // which phrase category to draw: 0 phrase, 1 short word
  readable: Uint8Array; // 1 for accents (preferred for discovery)
  stats: { total: number; byRegion: Record<string, number>; byKind: Record<string, number> };
}

const C = (hex: number) => new THREE.Color(hex);
export const PALETTE = {
  obsidian: C(0x050306),
  plum: C(0x170a18),
  rose: C(0xff69b4),
  pearl: C(0xffd6e8),
  lavender: C(0xd9b8ff),
  chrome: C(0xe8e8f0),
  hot: C(0xff369b),
  white: C(0xfff4fa),
};

interface Draft {
  x: number; y: number; z: number;
  tx: number; ty: number;
  h: number;
  kind: Kind;
  color: THREE.Color;
  bright: number;
  short?: boolean;
}

function wingDrafts(shape: WingShape, budget: number, rng: Rng, isHind: boolean): Draft[] {
  const out: Draft[] = [];
  const tmp = new THREE.Color();
  const colorAt = (x: number, y: number, kind: Kind): THREE.Color => {
    const r = Math.hypot(x, y) / shape.maxR;
    const c = new THREE.Color();
    if (kind === Kind.Vein) return c.copy(PALETTE.chrome).lerp(PALETTE.pearl, rng() * 0.5);
    if (kind === Kind.Margin) return c.copy(PALETTE.chrome).lerp(PALETTE.lavender, 0.35 + rng() * 0.4);
    if (kind === Kind.Spot) return c.copy(PALETTE.hot).lerp(PALETTE.white, rng() * 0.35);
    // interior gradient: hot rose near the body → pearl → lavender at the edge
    if (r < 0.45) c.copy(PALETTE.hot).lerp(PALETTE.rose, r / 0.45);
    else if (r < 0.8) c.copy(PALETTE.rose).lerp(PALETTE.pearl, (r - 0.45) / 0.35);
    else c.copy(PALETTE.pearl).lerp(PALETTE.lavender, clamp((r - 0.8) / 0.2) * 0.7);
    if (isHind && y < -2.2) c.lerp(PALETTE.lavender, 0.45);
    if (rng() < 0.12) c.lerp(tmp.copy(PALETTE.white), 0.5);
    return c;
  };

  // 1) outline: words placed one after another so the silhouette reads as a line of text
  const placeAlong = (line: V2[], closed: boolean, kind: Kind, h: number, gap: number, lanes: number[]) => {
    const L = polyLength(line, closed);
    for (const lane of lanes) {
      let s = rng() * 0.05;
      while (s < L) {
        const w = h * range(rng, 3.2, 7.5);
        const p = atLength(line, s + w / 2, closed);
        // lane offset along the normal
        const nx = -p.ty, ny = p.tx;
        out.push({
          x: p.x + nx * lane, y: p.y + ny * lane, z: 0,
          tx: p.tx, ty: p.ty, h, kind,
          color: colorAt(p.x, p.y, kind), bright: kind === Kind.Margin ? 1.3 : kind === Kind.Spot ? 1.4 : 0.9,
          short: kind === Kind.Vein && rng() < 0.0,
        });
        s += w + gap;
      }
    }
  };
  placeAlong(shape.outline, true, Kind.Margin, 0.034, 0.012, [0, 0.05]);
    for (const v of shape.veins) placeAlong(v, false, Kind.Vein, 0.013, 0.006, [0]);
  for (const sp of shape.spots) {
    for (const [rr, h] of [[sp.r, 0.026], [sp.r * 0.62, 0.02], [sp.r * 1.35, 0.022]] as const) {
      const ring: V2[] = [];
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        ring.push([sp.c[0] + Math.cos(a) * rr, sp.c[1] + Math.sin(a) * rr]);
      }
      placeAlong(ring, true, Kind.Spot, h, 0.01, [0]);
    }
  }

  // 2) interior: nested contour lines of text parallel to the outer margin (like guilloché
  //    engraving), converging towards the body. Spacing is solved so the wing gets its exact budget.
  const accents = Math.max(0, Math.round((budget - out.length) * 0.03));
  const contourBudget = Math.max(0, budget - out.length - accents);
  const spotHit = (x: number, y: number) => shape.spots.some((sp) => Math.hypot(x - sp.c[0], y - sp.c[1]) < sp.r * 1.5);
  const bandColor = (sc: number, x: number, y: number): THREE.Color => {
    const c = new THREE.Color();
    if (sc > 0.87) c.copy(PALETTE.pearl).lerp(PALETTE.lavender, 0.4);
    else if (sc > 0.74) c.copy(PALETTE.pearl).lerp(PALETTE.rose, 0.2);
    else if (sc > 0.66) c.copy(PALETTE.rose).lerp(PALETTE.pearl, 0.35);
    else if (sc > 0.6) c.copy(PALETTE.pearl);
    else if (sc > 0.36) c.copy(PALETTE.rose).lerp(PALETTE.hot, (0.6 - sc) / 0.24);
    else c.copy(PALETTE.hot);
    if (isHind && y < -2.1) c.lerp(PALETTE.lavender, 0.5);
    void x;
    return c;
  };
  const contours = (ds: number, emit: boolean): number => {
    let n = 0;
    const lrng = mulberry32(1234);
    let k = 0;
    for (let sc = 0.935; sc > 0.05; sc -= ds * (0.7 + 0.3 * sc), k++) {
      const wob = 0.018 + 0.01 * (k % 3);
      const [cx, cy] = shape.center;
      const line: V2[] = shape.outline.map(([x, y]) => {
        const ang = Math.atan2(y - cy, x - cx);
        const f = sc * (1 + wob * Math.sin(ang * 11 + k * 1.3));
        return [cx + (x - cx) * f, cy + (y - cy) * f];
      });
      const h = 0.015 + 0.012 * sc;
      const L = polyLength(line, true);
      let pos = lrng() * 0.1;
      while (pos < L) {
        const w = h * (3.2 + lrng() * 4.3);
        const p = atLength(line, pos + w / 2, true);
        pos += w + h * 0.45;
        if (spotHit(p.x, p.y)) continue;
        if (isHind && p.y < -2.3 && sc < 0.85) continue; // keep the tail from bunching up
        // veins read as fine dark channels cutting through the bands
        if (shape.veins.some((v) => distToPolyline(v, p.x, p.y, false).d < 0.034 + 0.01 * sc)) continue;
        if (emit) {
          out.push({
            x: p.x, y: p.y, z: (lrng() - 0.5) * 0.01 - (1 - sc) * 0.02,
            tx: p.tx, ty: p.ty, h, kind: Kind.Interior,
            color: bandColor(sc, p.x, p.y).lerp(PALETTE.white, lrng() < 0.08 ? 0.5 : 0),
            bright: 0.85 + 0.25 * lrng() + (sc > 0.6 && sc < 0.66 ? 0.25 : 0),
          });
          if (out.length >= budget - accents) return n + 1;
        }
        n++;
      }
    }
    return n;
  };
  let lo = 0.004, hi = 0.2;
  for (let it = 0; it < 32; it++) {
    const mid = (lo + hi) / 2;
    if (contours(mid, false) > contourBudget) lo = mid;
    else hi = mid;
  }
  contours(lo, true);
  // spot cores: a few hot words inside each eyespot
  for (const sp of shape.spots) {
    for (let j = 0; j < 14 && out.length < budget - accents; j++) {
      const a = rng() * 6.283, r = Math.sqrt(rng()) * sp.r * 0.45;
      out.push({
        x: sp.c[0] + Math.cos(a) * r, y: sp.c[1] + Math.sin(a) * r, z: 0.01, tx: 1, ty: 0, h: 0.018,
        kind: Kind.Spot, color: PALETTE.white.clone().lerp(PALETTE.hot, 0.3), bright: 1.3,
      });
    }
  }
  // accents: a few larger, brighter phrases you can almost read from afar
  let guard = 0;
  while (out.length < budget && guard++ < 100000) {
    const x = range(rng, 0.2, 3.5);
    const y = isHind ? range(rng, -2.8, 0.3) : range(rng, -0.2, 2.3);
    if (!inPoly(shape.outline, x, y)) continue;
    const e = distToPolyline(shape.outline, x, y, true);
    if (e.d < 0.12 || spotHit(x, y)) continue;
    // follow the contour through this point: tangent of the outline at the same angle from the centre
    const [cx, cy] = shape.center;
    const ang = Math.atan2(y - cy, x - cx);
    let bi = 0, bd = Infinity;
    shape.outline.forEach(([ox, oy], j) => {
      const dd = Math.abs(Math.atan2(Math.sin(Math.atan2(oy - cy, ox - cx) - ang), Math.cos(Math.atan2(oy - cy, ox - cx) - ang)));
      if (dd < bd) { bd = dd; bi = j; }
    });
    const o1 = shape.outline[bi], o2 = shape.outline[(bi + 1) % shape.outline.length];
    const tl = Math.hypot(o2[0] - o1[0], o2[1] - o1[1]) || 1;
    out.push({
      x, y, z: 0.02, tx: (o2[0] - o1[0]) / tl, ty: (o2[1] - o1[1]) / tl, h: range(rng, 0.042, 0.056), kind: Kind.Accent,
      color: PALETTE.white.clone().lerp(PALETTE.pearl, 0.5), bright: 1.1,
    });
  }
  // structured parts may exceed the budget on tiny budgets; trim deterministically
  if (out.length > budget) out.length = budget;
  return out;
}

function bodyDrafts(rng: Rng): Draft3D[] {
  const out: Draft3D[] = [];
  // radius profile along the body axis: head, thorax, tapered abdomen
  const radius = (y: number): number => {
    if (y > 0.6) return 0.105 * Math.sqrt(Math.max(0, 1 - ((y - 0.7) / 0.11) ** 2));
    if (y > -0.24) return 0.14 * Math.sqrt(Math.max(0, 1 - ((y - 0.18) / 0.44) ** 2)) + 0.02;
    const t = (-0.24 - y) / 1.56;
    return 0.12 * Math.sin(Math.PI * (0.1 + t * 0.88)) * (1 - 0.3 * t) + 0.012;
  };
  const lanes = 18;
  for (let l = 0; l < lanes; l++) {
    const ang = (l / lanes) * Math.PI * 2 + 0.09;
    const nx = Math.cos(ang), nz = Math.sin(ang);
    const front = Math.max(0, nz);
    let y = 0.8 - rng() * 0.05;
    while (y > -1.8) {
      const h = 0.026;
      const w = h * range(rng, 2.4, 4.4);
      const yc = y - w / 2;
      const r = radius(yc);
      if (r > 0.015) {
        const t = clamp((0.8 - yc) / 2.6);
        out.push({
          x: nx * r, y: yc, z: nz * r,
          tangent: [0, 1, 0],
          normal: [nx, 0, nz],
          h, kind: Kind.Body,
          color: PALETTE.white.clone().lerp(PALETTE.rose, 0.15 + t * 0.55),
          bright: 1.8 + front * 1.4, short: true,
        });
      }
      y -= w + 0.008;
    }
  }
  return out;
}

interface Draft3D {
  x: number; y: number; z: number;
  tangent: [number, number, number];
  normal: [number, number, number];
  h: number; kind: Kind; color: THREE.Color; bright: number; short?: boolean;
}

function antennaDrafts(rng: Rng, side: 1 | -1, budget: number): Draft3D[] {
  const out: Draft3D[] = [];
  const a: V2 = [0.035, 0.78], c: V2 = [0.2, 1.75], b: V2 = [0.82, 2.25];
  const curve = quadBezier(a, c, b, 40);
  const L = polyLength(curve, false);
  let lane = 0;
  while (out.length < budget) {
    let s = rng() * 0.03;
    while (s < L && out.length < budget) {
      const club = s / L > 0.86;
      const h = club ? 0.026 : 0.019;
      const w = h * range(rng, 2.6, 4.2);
      const p = atLength(curve, s + w / 2, false);
      const off = (lane % 3 - 1) * (club ? 0.02 : 0.009);
      let tx = p.tx * side, ty = p.ty;
      if (tx < 0) { tx = -tx; ty = -ty; }
      out.push({
        x: (p.x - p.ty * off) * side, y: p.y + p.tx * off, z: 0.02 + (lane % 2) * 0.008,
        tangent: [tx, ty, 0], normal: [0, 0, 1],
        h, kind: Kind.Antenna,
        color: club ? PALETTE.hot.clone().lerp(PALETTE.white, 0.25) : PALETTE.chrome.clone(),
        bright: club ? 3.2 : 2.6, short: true,
      });
      s += w + 0.004;
    }
    lane++;
  }
  return out;
}

/** Puffy 3D heart: point + normal on its surface. */
export function heartPoint(rng: Rng, scale = 2.05): { p: THREE.Vector3; n: THREE.Vector3 } {
  for (;;) {
    const x = range(rng, -1.25, 1.25), y = range(rng, -1.1, 1.35);
    const f = Math.pow(x * x + y * y - 1, 3) - x * x * y * y * y;
    if (f > 0) continue;
    const depth = 0.5 * Math.pow(clamp(-f), 0.32);
    const side = rng() < 0.62 ? 1 : -1;
    const z = depth * side;
    const p = new THREE.Vector3(x * scale, y * scale + 0.05, z * scale);
    // normal ≈ blend of radial outward (x,y) and z
    const n = new THREE.Vector3(x * 0.6, y * 0.4, side * (0.5 + depth)).normalize();
    return { p, n };
  }
}

export function buildButterfly(seed = 20261219): ButterflyData {
  const rng = mulberry32(seed);
  const body = bodyDrafts(rng);
  const antL = antennaDrafts(rng, -1, 110);
  const antR = antennaDrafts(rng, 1, 110);
  const remaining = TOTAL_INSTANCES - body.length - antL.length - antR.length;
  const perSide = Math.floor(remaining / 2);
  const foreN = Math.round(perSide * 0.56);
  const hindN = perSide - foreN;
  const fore = wingDrafts(FORE, foreN, rng, false);
  const hind = wingDrafts(HIND, hindN, rng, true);
  // odd remainder (if any) goes to the body as an extra word
  while (body.length + antL.length + antR.length + (fore.length + hind.length) * 2 < TOTAL_INSTANCES) {
    body.push({ ...body[body.length - 1], y: body[body.length - 1].y - 0.01 });
  }

  const N = TOTAL_INSTANCES;
  const d: ButterflyData = {
    count: N,
    base: new Float32Array(N * 3),
    tangent: new Float32Array(N * 3),
    normal: new Float32Array(N * 3),
    size: new Float32Array(N * 2),
    region: new Float32Array(N),
    kind: new Float32Array(N),
    color: new Float32Array(N * 3),
    seed: new Float32Array(N * 4),
    start: new Float32Array(N * 3),
    delay: new Float32Array(N * 2),
    heart: new Float32Array(N * 3),
    phraseSlot: new Uint16Array(N),
    readable: new Uint8Array(N),
    stats: { total: N, byRegion: {}, byKind: {} },
  };

  let i = 0;
  const put = (
    x: number, y: number, z: number,
    t: [number, number, number], n: [number, number, number],
    h: number, region: Region, kind: Kind, color: THREE.Color, bright: number, short: boolean,
  ) => {
    if (i >= N) return;
    d.base.set([x, y, z], i * 3);
    d.tangent.set(t, i * 3);
    d.normal.set(n, i * 3);
    d.size[i * 2] = h;
    d.size[i * 2 + 1] = bright;
    d.region[i] = region;
    d.kind[i] = kind;
    d.color.set([color.r, color.g, color.b], i * 3);
    d.seed.set([rng(), rng(), rng(), rng()], i * 4);
    d.phraseSlot[i] = short ? 1 : 0;
    d.readable[i] = kind === Kind.Accent || kind === Kind.Vein || kind === Kind.Margin ? 1 : 0;
    const rn = REGION_NAMES[region], kn = KIND_NAMES[kind];
    d.stats.byRegion[rn] = (d.stats.byRegion[rn] ?? 0) + 1;
    d.stats.byKind[kn] = (d.stats.byKind[kn] ?? 0) + 1;
    i++;
  };

  // wings: right side as authored, left side mirrored with its own phrases
  const camber = (x: number, y: number, hind: boolean) =>
    0.22 * Math.sin(Math.PI * clamp(x / 3.7)) * (hind ? 0.8 : 1) - 0.04 * Math.abs(y) - (hind ? 0.08 : 0);
  const wing = (drafts: Draft[], hinge: THREE.Vector2, hind: boolean, regionR: Region, regionL: Region) => {
    for (const side of [1, -1] as const) {
      for (const dr of drafts) {
        const z = dr.z + camber(dr.x, dr.y, hind) + (dr.kind === Kind.Vein ? 0.012 : dr.kind === Kind.Margin ? 0.008 : 0);
        let tx = dr.tx * side, ty = dr.ty;
        if (tx < 0 || (Math.abs(tx) < 1e-3 && ty < 0)) { tx = -tx; ty = -ty; }
        const c = side === 1 ? dr.color : dr.color.clone().offsetHSL((rng() - 0.5) * 0.015, 0, 0);
        put(
          (hinge.x + dr.x) * side, hinge.y + dr.y, z,
          [tx, ty, 0], [0, 0, 1],
          dr.h, side === 1 ? regionR : regionL, dr.kind, c, dr.bright, false,
        );
      }
    }
  };
  wing(fore, HINGE_FORE, false, Region.RightFore, Region.LeftFore);
  wing(hind, HINGE_HIND, true, Region.RightHind, Region.LeftHind);
  for (const b of body) put(b.x, b.y, b.z, b.tangent, b.normal, b.h, Region.Body, b.kind, b.color, b.bright, true);
  for (const a of [...antL, ...antR]) put(a.x, a.y, a.z, a.tangent, a.normal, a.h, Region.Antenna, a.kind, a.color, a.bright, true);

  // assembly streams, dissolve order, heart targets
  for (let k = 0; k < N; k++) {
    const x = d.base[k * 3], y = d.base[k * 3 + 1];
    const s = d.seed[k * 4], s2 = d.seed[k * 4 + 1], s3 = d.seed[k * 4 + 2];
    // seven ribbons of words: each starts from its own point on a wide cylinder
    const stream = Math.floor(s * 7);
    const r = Math.hypot(x, y * 0.7);
    d.start[k * 3] = 8.5 + Math.sin(stream * 2.3) * 1.5 + (s2 - 0.5) * 1.2; // radius
    d.start[k * 3 + 1] = (stream / 7) * Math.PI * 2 + (s3 - 0.5) * 0.22; // angle
    d.start[k * 3 + 2] = Math.sin(stream * 1.9 + 0.5) * 3.2 + (s2 - 0.5) * 0.9 + y * 0.15; // height
    const kind = d.kind[k];
    const order = kind === Kind.Body || kind === Kind.Antenna ? 0.02 + s * 0.12
      : kind === Kind.Vein || kind === Kind.Margin || kind === Kind.Spot ? 0.12 + (r / 3.6) * 0.3 + s * 0.1
      : 0.22 + (r / 3.6) * 0.38 + s * 0.14;
    d.delay[k * 2] = order;
    d.delay[k * 2 + 1] = clamp(r / 3.6) * 0.55 + s3 * 0.12;
    const hp = heartPoint(rng);
    d.heart.set([hp.p.x, hp.p.y, hp.p.z], k * 3);
  }
  return d;
}

/**
 * Swarm assignment: picks well-spread seed points (farthest-point order) on the wings and gives every
 * word to its nearest seed among the first `count`. Returns mini index per instance plus each mini's
 * home position (local space) and region.
 */
export function assignSwarm(d: ButterflyData, count: number, seed = 7): { mini: Float32Array; home: Float32Array; homeRegion: Uint8Array } {
  const rng = mulberry32(seed);
  const N = d.count;
  const candidates: number[] = [];
  for (let k = 0; k < N; k++) if (d.region[k] <= Region.RightHind) candidates.push(k);
  const seeds: number[] = [candidates[Math.floor(rng() * candidates.length)]];
  const minD = new Float32Array(candidates.length).fill(Infinity);
  const sample = candidates.filter(() => rng() < 0.25);
  const sd = new Float32Array(sample.length).fill(Infinity);
  while (seeds.length < MAX_MINIS) {
    const last = seeds[seeds.length - 1];
    const lx = d.base[last * 3], ly = d.base[last * 3 + 1];
    let best = -1, bestD = -1;
    for (let j = 0; j < sample.length; j++) {
      const k = sample[j];
      const dx = d.base[k * 3] - lx, dy = d.base[k * 3 + 1] - ly;
      const dd = dx * dx + dy * dy;
      if (dd < sd[j]) sd[j] = dd;
      if (sd[j] > bestD) { bestD = sd[j]; best = k; }
    }
    seeds.push(best);
  }
  void minD;
  const M = Math.min(count, MAX_MINIS);
  const mini = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const x = d.base[k * 3], y = d.base[k * 3 + 1];
    let best = 0, bestD = Infinity;
    for (let m = 0; m < M; m++) {
      const s = seeds[m];
      const dx = d.base[s * 3] - x, dy = d.base[s * 3 + 1] - y;
      const dd = dx * dx + dy * dy;
      if (dd < bestD) { bestD = dd; best = m; }
    }
    mini[k] = best;
  }
  const home = new Float32Array(MAX_MINIS * 3);
  const homeRegion = new Uint8Array(MAX_MINIS);
  seeds.forEach((s, m) => {
    home.set([d.base[s * 3], d.base[s * 3 + 1], d.base[s * 3 + 2]], m * 3);
    homeRegion[m] = d.region[s];
  });
  return { mini, home, homeRegion };
}

/** Shared with the shader: wing flap transform of a local point, in place. */
export function flapLocal(
  out: THREE.Vector3, x: number, y: number, z: number, region: number, fore: [number, number], hind: [number, number],
): THREE.Vector3 {
  if (region > Region.RightHind) return out.set(x, y, z);
  const isFore = region <= Region.RightFore;
  const right = region === Region.RightFore || region === Region.RightHind;
  const hinge = isFore ? HINGE_FORE : HINGE_HIND;
  const ang = isFore ? fore[right ? 1 : 0] : hind[right ? 1 : 0];
  const lx = Math.abs(x) - hinge.x;
  const flex = 0.82 + 0.18 * clamp(lx / 3.2);
  const a = ang * flex;
  const ca = Math.cos(a), sa = Math.sin(a);
  const nx = lx * ca - z * sa;
  const nz = lx * sa + z * ca;
  return out.set((nx + hinge.x) * (right ? 1 : -1), y, nz);
}
