import * as THREE from 'three';

/**
 * Instanced miniature butterflies. Each one is two wing quads whose shape (forewing + hindwing,
 * veins, rim light, a tiny eyespot and the body) is drawn procedurally in the fragment shader.
 * Wings flap in the vertex shader. Position, heading and dorsal direction come from the CPU.
 */

const vertex = /* glsl */ `
precision highp float;
in vec3 position;
in vec3 aPos;
in vec3 aFwd;
in vec3 aUp;
in vec4 aParams; // alpha, scale, phase, flap rate
in vec3 aColor;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform float uTime;
uniform float uFlapAmp;
out vec2 vUv;
out vec3 vColor;
out float vAlpha;
out float vSide;

void main() {
  float side = sign(position.x);
  float u = abs(position.x);
  float flap = sin(uTime * aParams.w + aParams.z);
  float a = (0.35 + flap * 0.95) * uFlapAmp;
  vec3 R = normalize(cross(aFwd, aUp));
  vec3 lp = vec3(u * cos(a) * side, position.y, u * sin(a));
  vec3 world = aPos + (R * lp.x + aFwd * lp.y + aUp * lp.z) * aParams.y;
  vUv = vec2(u, position.y);
  vColor = aColor * (0.85 + 0.35 * (0.5 + 0.5 * flap));
  vAlpha = aParams.x;
  vSide = side;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const fragment = /* glsl */ `
precision highp float;
in vec2 vUv;
in vec3 vColor;
in float vAlpha;
in float vSide;
out vec4 fragColor;

float ellipse(vec2 p, vec2 c, vec2 r, float ang) {
  p -= c;
  float s = sin(ang), co = cos(ang);
  p = vec2(co * p.x + s * p.y, -s * p.x + co * p.y);
  return length(p / r) - 1.0;
}

void main() {
  if (vAlpha < 0.003) discard;
  vec2 p = vUv;                      // u: 0 at body → 1 at tip, v: -1 tail → 1 head
  float fw = ellipse(p, vec2(0.46, 0.34), vec2(0.56, 0.36), 0.55);
  float hw = ellipse(p, vec2(0.36, -0.36), vec2(0.4, 0.34), -0.5);
  float d = min(fw, hw);
  float aa = fwidth(d) * 1.5 + 0.02;
  float wing = 1.0 - smoothstep(-aa, aa, d);
  float rim = exp(-abs(d + 0.06) * 26.0);
  float ang = atan(p.y, p.x + 0.04);
  float veins = pow(abs(sin(ang * 7.0)), 40.0) * smoothstep(0.08, 0.5, length(p)) * 0.35;
  float spot = exp(-length(p - vec2(0.42, -0.4)) * 14.0);
  float grad = clamp(length(p) / 0.9, 0.0, 1.0);
  vec3 inner = vec3(1.0, 0.18, 0.55);
  vec3 outer = vec3(1.0, 0.84, 0.93);
  vec3 col = mix(inner, outer, grad) * vColor;
  col += vec3(0.85, 0.75, 1.0) * rim * 0.9 + vec3(1.0) * veins + vec3(1.0, 0.3, 0.6) * spot * 0.8;
  float body = (1.0 - smoothstep(0.035, 0.06, p.x)) * (1.0 - smoothstep(0.5, 0.62, abs(p.y + 0.05)));
  col = mix(col, vec3(1.0, 0.92, 0.97) * 1.4, body);
  float a = max(wing * (0.5 + 0.5 * grad + rim * 0.6), body);
  if (a < 0.01) discard;
  fragColor = vec4(col * 0.8, a * vAlpha * 0.62);
}
`;

export class MiniButterflies {
  readonly mesh: THREE.Mesh;
  readonly pos: Float32Array;
  readonly fwd: Float32Array;
  readonly up: Float32Array;
  readonly params: Float32Array;
  readonly color: Float32Array;
  private attrs: THREE.InstancedBufferAttribute[];
  readonly material: THREE.RawShaderMaterial;
  readonly geometry: THREE.InstancedBufferGeometry;

  constructor(readonly capacity: number) {
    const g = new THREE.InstancedBufferGeometry();
    // two quads: left wing x∈[-1,0], right wing x∈[0,1], y∈[-1,1]
    const pos = new Float32Array([
      -1, -1, 0, 0, -1, 0, 0, 1, 0, -1, 1, 0,
      0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0,
    ]);
    // nudge the inner edge so sign(position.x) is defined for both halves
    pos[3] = -1e-4; pos[6] = -1e-4; pos[12] = 1e-4; pos[21] = 1e-4;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    this.pos = new Float32Array(capacity * 3);
    this.fwd = new Float32Array(capacity * 3);
    this.up = new Float32Array(capacity * 3);
    this.params = new Float32Array(capacity * 4);
    this.color = new Float32Array(capacity * 3).fill(1);
    const mk = (arr: Float32Array, n: number) => {
      const a = new THREE.InstancedBufferAttribute(arr, n);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.attrs = [mk(this.pos, 3), mk(this.fwd, 3), mk(this.up, 3), mk(this.params, 4), mk(this.color, 3)];
    g.setAttribute('aPos', this.attrs[0]);
    g.setAttribute('aFwd', this.attrs[1]);
    g.setAttribute('aUp', this.attrs[2]);
    g.setAttribute('aParams', this.attrs[3]);
    g.setAttribute('aColor', this.attrs[4]);
    g.instanceCount = capacity;
    for (let i = 0; i < capacity; i++) {
      this.fwd[i * 3 + 1] = 1;
      this.up[i * 3 + 2] = 1;
    }
    this.geometry = g;
    this.material = new THREE.RawShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { uTime: { value: 0 }, uFlapAmp: { value: 1 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      glslVersion: THREE.GLSL3,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
  }

  commit(count = this.capacity): void {
    this.geometry.instanceCount = count;
    for (const a of this.attrs) a.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
