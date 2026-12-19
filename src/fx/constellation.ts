import * as THREE from 'three';
import { MiniButterflies } from '../swarm/minis';
import { clamp, smoothstep } from '../util/math';

/**
 * The secret: a small butterfly-shaped constellation that draws itself in the sky,
 * with a tiny butterfly resting on every star.
 */
const NODES: [number, number][] = [
  [0, 0.55], [0, 0], [0, -0.6], // body
  [0.5, 0.9], [1.15, 1.0], [1.3, 0.45], [0.75, 0.1], // right fore
  [0.7, -0.25], [1.05, -0.75], [0.45, -0.95], // right hind
  [-0.5, 0.9], [-1.15, 1.0], [-1.3, 0.45], [-0.75, 0.1],
  [-0.7, -0.25], [-1.05, -0.75], [-0.45, -0.95],
];
const EDGES: [number, number][] = [
  [0, 1], [1, 2], [0, 3], [3, 4], [4, 5], [5, 6], [6, 1], [1, 7], [7, 8], [8, 9], [9, 2],
  [0, 10], [10, 11], [11, 12], [12, 13], [13, 1], [1, 14], [14, 15], [15, 16], [16, 2],
];

export class Constellation {
  readonly group = new THREE.Group();
  readonly minis = new MiniButterflies(NODES.length);
  private lines: THREE.LineSegments;
  private lineMat: THREE.LineBasicMaterial;
  private start = -100;
  active = false;

  constructor() {
    const pos = new Float32Array(EDGES.length * 6);
    EDGES.forEach(([a, b], i) => {
      pos.set([NODES[a][0], NODES[a][1], 0, NODES[b][0], NODES[b][1], 0], i * 6);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setDrawRange(0, 0);
    this.lineMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(0xd9b8ff), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
    });
    this.lines = new THREE.LineSegments(g, this.lineMat);
    this.group.add(this.lines);
    this.group.add(this.minis.mesh);
    this.group.visible = false;
    NODES.forEach((_, i) => {
      this.minis.params.set([0, 0.09, i * 1.7, 9 + (i % 5)], i * 4);
      this.minis.color.set([1.1, 0.95, 1.15], i * 3);
    });
  }

  trigger(t: number, center: THREE.Vector3, scale: number): void {
    this.start = t;
    this.active = true;
    this.group.position.copy(center);
    this.group.scale.setScalar(scale);
    this.group.visible = true;
  }

  update(t: number): void {
    if (!this.active) return;
    const age = t - this.start;
    const draw = clamp(age / 2.2);
    const fade = 1 - smoothstep(7.5, 9, age);
    this.lines.geometry.setDrawRange(0, Math.floor(draw * EDGES.length) * 2);
    this.lineMat.opacity = 0.55 * fade;
    NODES.forEach(([x, y], i) => {
      const appear = smoothstep(0.1 + i * 0.1, 0.6 + i * 0.1, age) * fade;
      this.minis.pos.set([x + Math.sin(t * 0.8 + i) * 0.02, y + Math.cos(t * 0.9 + i) * 0.02, 0], i * 3);
      this.minis.fwd.set([0, 1, 0], i * 3);
      this.minis.up.set([0, 0.2, 1], i * 3);
      this.minis.params[i * 4] = appear;
    });
    this.minis.material.uniforms.uTime.value = t;
    this.minis.commit();
    if (age > 9) {
      this.active = false;
      this.group.visible = false;
    }
  }

  dispose(): void {
    this.lines.geometry.dispose();
    this.lineMat.dispose();
    this.minis.dispose();
  }
}
