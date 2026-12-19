import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/** Full-screen obsidian → plum backdrop with a soft halo behind the subject, vignette and fine grain. */
export class Backdrop {
  readonly mesh: THREE.Mesh;
  readonly uniforms = {
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uGlow: { value: 1 },
    uTint: { value: new THREE.Color(0xff69b4) },
    uBeat: { value: 0 },
  };
  constructor() {
    const g = new THREE.PlaneGeometry(2, 2);
    const m = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      depthTest: false,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        in vec3 position;
        out vec2 vUv;
        void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        in vec2 vUv;
        out vec4 fragColor;
        uniform float uTime;
        uniform float uAspect;
        uniform float uGlow;
        uniform float uBeat;
        uniform vec3 uTint;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec2 p = vUv - 0.5;
          p.x *= uAspect;
          float r = length(p * vec2(0.9, 1.0));
          vec3 obsidian = vec3(0.0015, 0.0009, 0.0018);
          vec3 plum = vec3(0.0086, 0.0031, 0.0093);
          vec3 col = mix(plum * 1.6, obsidian, smoothstep(0.0, 0.85, r));
          col += uTint * 0.018 * uGlow * (1.0 + uBeat * 0.6) * exp(-r * r * 5.0);
          col += vec3(0.008, 0.004, 0.014) * exp(-pow(length(p - vec2(0.25 * uAspect, 0.3)), 2.0) * 6.0);
          col *= 1.0 - smoothstep(0.45, 1.1, r) * 0.6;
          col += (hash(vUv * 1000.0 + fract(uTime) * 37.0) - 0.5) * 0.004;
          fragColor = vec4(max(col, 0.0), 1.0);
        }
      `,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

export class Post {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, w: number, h: number) {
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.9, 0.45, 0.55);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }
  setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
  }
  setBloom(enabled: boolean, strength = 0.85): void {
    this.bloom.enabled = enabled;
    this.bloom.strength = strength;
  }
  dispose(): void {
    this.composer.dispose();
    this.bloom.dispose();
  }
}
