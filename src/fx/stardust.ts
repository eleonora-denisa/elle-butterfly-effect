import * as THREE from 'three';
import { mulberry32 } from '../util/random';

const vertex = /* glsl */ `
precision highp float;
in vec3 position;
in vec4 aData; // size, phase, brightness, birth (trail) or -1 (background)
in vec3 aColor;
uniform mat4 projectionMatrix;
uniform mat4 modelViewMatrix;
uniform float uTime;
uniform float uPixel;
uniform float uLife;
uniform float uOpacity;
out vec3 vColor;
out float vAlpha;
void main() {
  vec3 p = position;
  float alpha;
  if (aData.w < 0.0) {
    p.x += sin(uTime * 0.05 + aData.y * 6.0) * 0.4;
    p.y += sin(uTime * 0.07 + aData.y * 9.0) * 0.3 + mod(uTime * 0.03 * (0.5 + aData.y), 1.0) * 0.0;
    alpha = (0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (0.6 + aData.y * 1.4) + aData.y * 40.0), 3.0)) * aData.z;
  } else {
    float age = uTime - aData.w;
    float k = clamp(age / uLife, 0.0, 1.0);
    p.y -= age * 0.12;
    p.x += sin(age * 3.0 + aData.y * 20.0) * 0.03;
    alpha = (1.0 - k) * (1.0 - k) * aData.z * step(0.0, age) * step(age, uLife);
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = aData.x * uPixel * (8.0 / -mv.z);
  vColor = aColor;
  vAlpha = alpha * uOpacity;
  gl_Position = projectionMatrix * mv;
}
`;

const fragment = /* glsl */ `
precision highp float;
in vec3 vColor;
in float vAlpha;
out vec4 fragColor;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  float core = exp(-r * r * 60.0);
  float star = exp(-abs(d.x * d.y) * 900.0) * exp(-r * 6.0) * 0.5;
  float a = (core + star) * vAlpha;
  if (a < 0.004) discard;
  fragColor = vec4(vColor * a, a);
}
`;

function material(): THREE.RawShaderMaterial {
  return new THREE.RawShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { uTime: { value: 0 }, uPixel: { value: 1 }, uLife: { value: 1.1 }, uOpacity: { value: 1 } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    glslVersion: THREE.GLSL3,
  });
}

/** Slow, twinkling pearl dust far behind the butterfly. */
export class Stardust {
  readonly points: THREE.Points;
  readonly material = material();
  constructor(count: number) {
    const rng = mulberry32(99);
    const pos = new Float32Array(count * 3);
    const data = new Float32Array(count * 4);
    const col = new Float32Array(count * 3);
    const palette = [new THREE.Color(0xffd6e8), new THREE.Color(0xd9b8ff), new THREE.Color(0xfff4fa), new THREE.Color(0xff69b4)];
    for (let i = 0; i < count; i++) {
      const r = 6 + rng() * 16;
      const th = rng() * Math.PI * 2;
      const ph = Math.acos(2 * rng() - 1);
      pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.7, -Math.abs(r * Math.sin(ph) * Math.sin(th)) - 2], i * 3);
      data.set([0.5 + rng() * 1.6, rng(), 0.25 + rng() * 0.55, -1], i * 4);
      const c = palette[Math.floor(rng() * palette.length)];
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aData', new THREE.BufferAttribute(data, 4));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
  }
  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

/** Pearl-pink stardust that trails the pointer. A ring buffer; old particles simply expire. */
export class Trail {
  readonly points: THREE.Points;
  readonly material = material();
  private pos: Float32Array;
  private data: Float32Array;
  private head = 0;
  private rng = mulberry32(5);
  private last = new THREE.Vector3(1e9, 0, 0);
  constructor(private capacity = 260) {
    this.pos = new Float32Array(capacity * 3);
    this.data = new Float32Array(capacity * 4);
    const col = new Float32Array(capacity * 3);
    const a = new THREE.Color(0xffd6e8), b = new THREE.Color(0xff69b4), c = new THREE.Color(0xfff4fa);
    for (let i = 0; i < capacity; i++) {
      this.data.set([0, 0, 0, -100], i * 4);
      const k = this.rng();
      const cc = k < 0.5 ? a : k < 0.8 ? c : b;
      col.set([cc.r, cc.g, cc.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aData', new THREE.BufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
  }

  /** Emit along the segment from the last pointer position. */
  emit(p: THREE.Vector3, t: number): void {
    const dist = this.last.x > 1e8 ? 0 : p.distanceTo(this.last);
    const n = Math.min(6, Math.floor(dist / 0.05));
    for (let k = 0; k < n; k++) {
      const f = (k + 1) / n;
      const i = this.head;
      this.head = (this.head + 1) % this.capacity;
      this.pos.set([
        this.last.x + (p.x - this.last.x) * f + (this.rng() - 0.5) * 0.06,
        this.last.y + (p.y - this.last.y) * f + (this.rng() - 0.5) * 0.06,
        this.last.z + (p.z - this.last.z) * f,
      ], i * 3);
      this.data.set([0.35 + this.rng() * 0.8, this.rng(), 0.35 + this.rng() * 0.4, t], i * 4);
    }
    this.last.copy(p);
    if (n > 0) {
      (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.points.geometry.getAttribute('aData') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  break(): void {
    this.last.set(1e9, 0, 0);
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
