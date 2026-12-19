import * as THREE from 'three';
import type { ButterflyData } from './geometry';
import { HINGE_FORE, HINGE_HIND } from './geometry';
import type { PhraseAtlas } from './atlas';

/**
 * The 12,000 word instances: one InstancedBufferGeometry quad, one draw call.
 * All motion that every word shares (flapping, assembly streams, dissolve into the swarm, the heart)
 * runs in the vertex shader. The CPU only drives a handful of uniforms per frame.
 */

const vertex = /* glsl */ `
precision highp float;
precision highp sampler2D;

in vec3 position;
in vec3 aBase;
in vec3 aTangent;
in vec3 aNormal;
in vec2 aSize;    // height, brightness
in vec2 aMeta;    // region, kind
in vec3 aColor;
in vec4 aSeed;
in vec3 aStart;   // cylinder radius, angle, height
in vec2 aDelay;   // assembly delay, dissolve delay
in vec3 aHeart;
in vec4 aUV;
in float aAspect;
in float aMini;

uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat4 uModel;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uAssemble;
uniform float uDissolve;
uniform float uHeart;
uniform float uBeat;
uniform vec2 uFore;
uniform vec2 uHind;
uniform vec4 uPointer;     // local xyz, strength
uniform vec4 uRipples[4];  // local x, y, start time, strength
uniform vec2 uPulse;       // radius, intensity
uniform float uHighlight;
uniform float uReduced;
uniform sampler2D uMiniTex;
uniform float uOpacity;
uniform float uWordScale;
uniform vec3 uTint;
uniform float uGain;
uniform vec2 uDof; // focus distance, strength (0 = off)

out vec2 vUv;
out vec2 vQuad;
out vec3 vColor;
out float vAlpha;
out float vBlur;

const vec2 HF = vec2(${HINGE_FORE.x.toFixed(3)}, ${HINGE_FORE.y.toFixed(3)});
const vec2 HH = vec2(${HINGE_HIND.x.toFixed(3)}, ${HINGE_HIND.y.toFixed(3)});

vec3 rotY(vec3 v, float a) {
  float c = cos(a), s = sin(a);
  return vec3(v.x * c - v.z * s, v.y, v.x * s + v.z * c);
}

void main() {
  float region = aMeta.x;
  float kind = aMeta.y;
  vec3 p = aBase;
  vec3 T = aTangent;
  vec3 N = aNormal;
  float glow = 0.0;
  float scale = 1.0;

  // ── presence: words near the pointer lift towards you and brighten
  vec2 toP = aBase.xy - uPointer.xy;
  float dp = length(toP);
  float near = uPointer.w * exp(-dp * dp / 0.16);
  p.z += near * (0.16 + aSeed.x * 0.1);
  p.xy += (toP / max(dp, 1e-3)) * near * 0.05;
  glow += near * 0.9;

  // ── ripples from wing touches
  for (int i = 0; i < 4; i++) {
    vec4 r = uRipples[i];
    float age = uTime - r.z;
    if (r.w > 0.0 && age > 0.0 && age < 3.0) {
      float dist = length(aBase.xy - r.xy);
      float ring = dist - age * 2.4;
      float env = exp(-ring * ring * 10.0) * exp(-age * 1.3) * r.w;
      p.z += sin(ring * 16.0) * env * 0.08;
      glow += env * 1.4;
    }
  }

  // ── light pulse expanding from the body (assembly finale, heartbeat)
  float rr = length(aBase.xy * vec2(1.0, 0.8));
  float band = rr - uPulse.x;
  glow += uPulse.y * exp(-band * band * 3.0);

  // ── wing articulation: rotate around the body axis, the outer wing bends a little more
  if (region < 3.5) {
    bool fore = region < 1.5;
    bool right = mod(region, 2.0) > 0.5;
    vec2 h = fore ? HF : HH;
    float ang = fore ? (right ? uFore.y : uFore.x) : (right ? uHind.y : uHind.x);
    float lx = abs(p.x) - h.x;
    float a = ang * (0.82 + 0.18 * clamp(lx / 3.2, 0.0, 1.0));
    vec3 q = rotY(vec3(lx, p.y, p.z), a);
    p = vec3((q.x + h.x) * (right ? 1.0 : -1.0), q.y, q.z);
    vec3 t2 = rotY(vec3(T.x * (right ? 1.0 : -1.0), T.y, T.z), a);
    T = vec3(t2.x * (right ? 1.0 : -1.0), t2.y, t2.z);
    vec3 n2 = rotY(vec3(N.x * (right ? 1.0 : -1.0), N.y, N.z), a);
    N = vec3(n2.x * (right ? 1.0 : -1.0), n2.y, n2.z);
  }

  // ── assembly: words stream in on spiralling cylinders around the body axis
  float q = clamp((uAssemble * 1.75 - aDelay.x) / 1.0, 0.0, 1.0);
  float e = 1.0 - pow(1.0 - q, 3.0);
  float eY = smoothstep(0.0, 1.0, q);
  float rt = length(p.xz);
  float tht = atan(p.z, p.x);
  float dth = mod(aStart.y - tht + 3.14159, 6.28318) - 3.14159;
  float turns = (1.05 + 0.25 * fract(aStart.y * 0.6)) * (1.0 - uReduced);
  float th = tht + (dth + 6.28318 * turns) * (1.0 - e) * (1.0 - uReduced);
  float rad = mix(mix(aStart.x, rt, uReduced), rt, e);
  vec3 local = vec3(rad * cos(th), mix(mix(aStart.z, p.y, uReduced), p.y, eY), rad * sin(th));
  local.z -= (1.0 - e) * 5.0 * (1.0 - uReduced);
  if (q >= 1.0) local = p;
  vec3 flightT = normalize(vec3(-sin(th), 0.0, cos(th)));
  float inFlight = (1.0 - e) * (1.0 - uReduced);
  glow += (1.0 - e) * e * 3.0 * (1.0 - uReduced);
  float alpha = smoothstep(0.0, 0.3, q);

  vec3 world = (uModel * vec4(local, 1.0)).xyz;
  mat3 m3 = mat3(uModel);
  T = normalize(mix(T, flightT, inFlight));
  T = normalize(m3 * T);
  N = normalize(m3 * N);

  // ── butterfly effect: each word lets go and follows its little butterfly
  float sd = clamp((uDissolve * 1.6 - aDelay.y) / 0.6, 0.0, 1.0);
  if (sd > 0.0) {
    float es = smoothstep(0.0, 1.0, sd);
    int mi = int(aMini + 0.5);
    vec4 m0 = texelFetch(uMiniTex, ivec2(mi, 0), 0);
    vec4 m1 = texelFetch(uMiniTex, ivec2(mi, 1), 0);
    vec3 off = (aSeed.xyz - 0.5) * vec3(0.42, 0.42, 0.3) * m1.w;
    off -= m1.xyz * (0.05 + aSeed.w * 0.22);
    vec3 target = m0.xyz + off;
    vec3 bulge = (N * 0.7 + (aSeed.wzy - 0.5)) * sin(es * 3.14159) * 0.9 * (1.0 - uReduced);
    world = mix(world, target, es) + bulge;
    scale *= mix(1.0, 0.34, es);
    alpha *= mix(1.0, 0.2, es);
    glow += sin(es * 3.14159) * 0.8;
  }

  // ── it was always you: the words become a beating heart
  float hq = clamp((uHeart * 1.55 - aSeed.y * 0.55) / 1.0, 0.0, 1.0);
  if (hq > 0.0) {
    float eh = smoothstep(0.0, 1.0, hq);
    vec3 hp = aHeart * (1.0 + uBeat * 0.055);
    world = mix(world, hp, eh);
    scale = mix(scale, 0.62 + aSeed.x * 0.3, eh);
    alpha = mix(alpha, 0.16 + 0.12 * step(0.93, aSeed.w), eh);
    T = normalize(mix(T, vec3(1.0, 0.0, 0.0), eh));
    N = normalize(mix(N, vec3(0.0, 0.0, 1.0), eh));
    glow += uBeat * 0.5 * eh;
  }

  // ── the discovered phrase pops out
  float hl = float(abs(float(gl_InstanceID) - uHighlight) < 0.5);
  scale *= 1.0 + hl * 0.6;
  glow += hl * 2.2;
  world += N * hl * 0.08;

  float h = aSize.x * scale * uWordScale;
  vec3 B = normalize(cross(N, T));
  world += T * (position.x * h * aAspect) + B * (position.y * h);

  // view-dependent iridescence: pearl → lavender → rose as the surface turns
  vec3 V = normalize(uCamPos - world);
  float f = dot(N, V);
  vec3 iri = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.18, 0.36) + f * 0.9 + aSeed.x * 0.2 + 0.55));
  iri = mix(vec3(1.0, 0.72, 0.9), iri, 0.55);
  float sheen = pow(max(0.0, sin(aBase.x * 1.1 + aBase.y * 0.7 - uTime * 0.55)), 18.0);
  vec3 col = aColor * mix(vec3(1.0), iri, 0.22) * aSize.y * 1.6;
  col += vec3(1.0, 0.92, 0.97) * (sheen * 0.55 + pow(1.0 - abs(f), 3.0) * 0.25);
  col *= uTint * uGain;
  col *= 1.0 + glow;
  col = mix(col, vec3(1.0, 0.96, 0.99) * 2.2, hl * 0.7);

  vColor = col;
  vAlpha = alpha * uOpacity * (0.55 + 0.45 * smoothstep(-0.2, 0.35, abs(f)));
  float camDist = length(uCamPos - world);
  vBlur = uDof.y > 0.0 ? clamp(abs(camDist - uDof.x) * uDof.y, 0.0, 5.0) : 0.0;
  vQuad = position.xy + 0.5;
  vUv = mix(aUV.xy, aUV.zw, vQuad);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const fragment = /* glsl */ `
precision highp float;
uniform sampler2D uAtlas;
uniform float uXray;
in vec2 vUv;
in vec2 vQuad;
in vec3 vColor;
in float vAlpha;
in float vBlur;
out vec4 fragColor;

void main() {
  float a = texture(uAtlas, vUv, vBlur).r * (1.0 + vBlur * 0.35);
  vec3 col = vColor * a * (1.0 - vBlur * 0.09);
  float alpha = a;
  if (uXray > 0.0) {
    vec2 d = min(vQuad, 1.0 - vQuad);
    vec2 fw = fwidth(vQuad) * 1.2;
    float edge = 1.0 - min(smoothstep(0.0, fw.x, d.x), smoothstep(0.0, fw.y, d.y));
    col += vec3(0.55, 0.75, 1.0) * edge * uXray * 0.9;
    alpha = max(alpha, edge * uXray * 0.9);
  }
  if (alpha < 0.01) discard;
  fragColor = vec4(col, alpha * vAlpha);
}
`;

export interface WordUniforms {
  [k: string]: THREE.IUniform;
}

export class Words {
  readonly mesh: THREE.Mesh;
  readonly geometry: THREE.InstancedBufferGeometry;
  readonly material: THREE.RawShaderMaterial;
  readonly uniforms: WordUniforms;
  readonly phraseIndex: Uint16Array;
  private uvAttr: THREE.InstancedBufferAttribute;
  private aspectAttr: THREE.InstancedBufferAttribute;
  private miniAttr: THREE.InstancedBufferAttribute;

  constructor(readonly data: ButterflyData, atlas: PhraseAtlas, miniTex: THREE.DataTexture) {
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    const ia = (arr: Float32Array, size: number) => new THREE.InstancedBufferAttribute(arr, size);
    g.setAttribute('aBase', ia(data.base, 3));
    g.setAttribute('aTangent', ia(data.tangent, 3));
    g.setAttribute('aNormal', ia(data.normal, 3));
    g.setAttribute('aSize', ia(data.size, 2));
    const meta = new Float32Array(data.count * 2);
    for (let i = 0; i < data.count; i++) {
      meta[i * 2] = data.region[i];
      meta[i * 2 + 1] = data.kind[i];
    }
    g.setAttribute('aMeta', ia(meta, 2));
    g.setAttribute('aColor', ia(data.color, 3));
    g.setAttribute('aSeed', ia(data.seed, 4));
    g.setAttribute('aStart', ia(data.start, 3));
    g.setAttribute('aDelay', ia(data.delay, 2));
    g.setAttribute('aHeart', ia(data.heart, 3));
    this.uvAttr = ia(new Float32Array(data.count * 4), 4);
    this.aspectAttr = ia(new Float32Array(data.count), 1);
    this.miniAttr = ia(new Float32Array(data.count), 1);
    g.setAttribute('aUV', this.uvAttr);
    g.setAttribute('aAspect', this.aspectAttr);
    g.setAttribute('aMini', this.miniAttr);
    g.instanceCount = data.count;
    this.geometry = g;
    this.phraseIndex = new Uint16Array(data.count);

    const ripples = [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -10, 0));
    this.uniforms = {
      uModel: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uTime: { value: 0 },
      uAssemble: { value: 0 },
      uDissolve: { value: 0 },
      uHeart: { value: 0 },
      uBeat: { value: 0 },
      uFore: { value: new THREE.Vector2() },
      uHind: { value: new THREE.Vector2() },
      uPointer: { value: new THREE.Vector4(99, 99, 0, 0) },
      uRipples: { value: ripples },
      uPulse: { value: new THREE.Vector2(-5, 0) },
      uHighlight: { value: -1 },
      uReduced: { value: 0 },
      uMiniTex: { value: miniTex },
      uOpacity: { value: 1 },
      uWordScale: { value: 1 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uGain: { value: 1 },
      uDof: { value: new THREE.Vector2(0, 0) },
      uAtlas: { value: atlas.texture },
      uXray: { value: 0 },
    };
    this.material = new THREE.RawShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      glslVersion: THREE.GLSL3,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
  }

  /** Points every instance at a phrase in the atlas. `pool` limits wing phrases (mood); personal phrases get a share. */
  assignPhrases(atlas: PhraseAtlas, pool: number[], rng: () => number): void {
    const { data } = this;
    const shortCount = atlas.entries.length - atlas.shortStart - (atlas.entries.length - atlas.personalStart);
    const personal = atlas.entries.length - atlas.personalStart;
    for (let i = 0; i < data.count; i++) {
      let idx: number;
      if (data.phraseSlot[i] === 1) {
        idx = atlas.shortStart + Math.floor(rng() * shortCount);
      } else if (personal > 0 && data.readable[i] && rng() < 0.09) {
        idx = atlas.personalStart + Math.floor(rng() * personal);
      } else {
        idx = pool[Math.floor(rng() * pool.length)];
      }
      this.phraseIndex[i] = idx;
      const e = atlas.entries[idx];
      this.uvAttr.setXYZW(i, e.uv[0], e.uv[1], e.uv[2], e.uv[3]);
      this.aspectAttr.setX(i, e.aspect);
    }
    this.uvAttr.needsUpdate = true;
    this.aspectAttr.needsUpdate = true;
    this.uniforms.uAtlas.value = atlas.texture;
  }

  setMiniAssignment(mini: Float32Array): void {
    (this.miniAttr.array as Float32Array).set(mini);
    this.miniAttr.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
