import type * as THREE from 'three';
import type { Experience } from '../app/experience';
import type { UI } from '../ui/ui';
import type { GiftPanel } from '../ui/giftPanel';
import type { Gift } from '../share/gift';
import type { Layer } from './capture';

export interface CamKey {
  t: number;
  p: [number, number, number];
  l: [number, number, number];
  fov?: number;
  hold?: boolean;
}

export interface TextItem {
  slot: 'kicker' | 'hook' | 'mid' | 'cta' | 'brand';
  text: string;
  from: number;
  to: number;
  fade?: number;
}

export interface Ctx {
  exp: Experience;
  ui: UI;
  panel: GiftPanel;
  layer: Layer;
  readonly t: number;
  once(key: string, at: number, fn: () => void): void;
  setGift(g: Gift | null): void;
  pointer(nx: number, ny: number): void;
  hidePointer(): void;
  tapAt(nx: number, ny: number, visualOnly?: boolean): void;
  when(key: string, cond: () => boolean, fn: () => void): void;
  screenOfLocal(x: number, y: number, z?: number): [number, number];
  worldOfInstance(i: number): THREE.Vector3;
}

export interface Shot {
  title: string;
  duration: number;
  cover?: number;
  camera?: CamKey[];
  text?: TextItem[];
  finale?: { from: number; to?: number; sub?: boolean };
  phrases?: boolean;
  flash?: number[];
  /** how strong the top scrim is behind the hook at time t (default 1) */
  scrim?(t: number): number;
  setup(c: Ctx): void;
  update?(c: Ctx, t: number): void;
  overlay?(c: Ctx, t: number): void;
}
