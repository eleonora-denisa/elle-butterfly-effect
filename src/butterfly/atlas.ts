import * as THREE from 'three';
import { PHRASES, SHORT_WORDS } from './phrases';

export interface AtlasEntry {
  text: string;
  /** u0, v0, u1, v1 in texture space (v already flipped for flipY textures). */
  uv: [number, number, number, number];
  /** width / height of the rendered phrase box. */
  aspect: number;
}

export interface PhraseAtlas {
  texture: THREE.CanvasTexture;
  entries: AtlasEntry[];
  /** index of the first short (monospace) word. */
  shortStart: number;
  /** index of the first personal phrase (entries.length if none). */
  personalStart: number;
  canvas: HTMLCanvasElement;
}

const WIDTH = 2048;
const FONT_PX = 40;
const ROW = 56;
const PAD_X = 14;

const SERIF = `italic 400 ${FONT_PX}px "Instrument Serif", "Times New Roman", serif`;
const MONO = `500 ${Math.round(FONT_PX * 0.72)}px "JetBrains Mono", ui-monospace, monospace`;

/**
 * Renders every phrase once into a single texture. Each of the 12,000 instances
 * samples its own phrase rectangle from it, so text is real glyphs on real quads.
 */
export function buildAtlas(personal: string[] = [], existing?: PhraseAtlas): PhraseAtlas {
  const items: { text: string; font: string; mono: boolean }[] = [];
  for (const p of PHRASES) items.push({ text: p.text, font: SERIF, mono: false });
  const shortStart = items.length;
  for (const w of SHORT_WORDS) items.push({ text: w, font: MONO, mono: true });
  const personalStart = items.length;
  for (const t of personal) items.push({ text: t, font: SERIF, mono: false });

  const canvas = existing?.canvas ?? document.createElement('canvas');
  const prevHeight = existing ? existing.canvas.height : 0;
  const ctx = canvas.getContext('2d', { willReadFrequently: false })!;

  // measure + shelf-pack
  const boxes: { x: number; y: number; w: number; scale: number }[] = [];
  let x = 0;
  let y = 0;
  for (const it of items) {
    ctx.font = it.font;
    const spacing = it.mono ? 0.16 * FONT_PX * 0.72 : 0;
    let w = ctx.measureText(it.text).width + spacing * it.text.length + PAD_X * 2;
    let scale = 1;
    if (w > WIDTH) {
      scale = WIDTH / w;
      w = WIDTH;
    }
    w = Math.ceil(w);
    if (x + w > WIDTH) {
      x = 0;
      y += ROW;
    }
    boxes.push({ x, y, w, scale });
    x += w;
  }
  const height = Math.ceil((y + ROW) / 4) * 4;

  canvas.width = WIDTH;
  canvas.height = height;
  ctx.clearRect(0, 0, WIDTH, height);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, WIDTH, height);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';

  const entries: AtlasEntry[] = [];
  items.forEach((it, i) => {
    const b = boxes[i];
    ctx.save();
    ctx.font = it.font;
    if (it.mono && 'letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${0.16 * FONT_PX * 0.72}px`;
    }
    ctx.translate(b.x + PAD_X * b.scale, b.y + ROW / 2 + (it.mono ? 1 : 3));
    ctx.scale(b.scale, b.scale);
    ctx.fillText(it.text, 0, 0);
    ctx.restore();
    entries.push({
      text: it.text,
      uv: [b.x / WIDTH, 1 - (b.y + ROW) / height, (b.x + b.w) / WIDTH, 1 - b.y / height],
      aspect: b.w / ROW,
    });
  });

  let texture = existing?.texture;
  if (texture && prevHeight !== height) {
    texture.dispose();
    texture = undefined;
  }
  if (!texture) {
    texture = new THREE.CanvasTexture(canvas);
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.colorSpace = THREE.NoColorSpace;
  }
  texture.needsUpdate = true;

  return { texture, entries, shortStart, personalStart, canvas };
}
