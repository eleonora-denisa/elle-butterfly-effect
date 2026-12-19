import type { Mood } from '../butterfly/phrases';

/**
 * Personal butterflies are encoded in the URL fragment (#…). Fragments are never sent to the
 * server, nothing is stored anywhere, and every value is sanitised on the way in and out.
 * Everything here is rendered with textContent or drawn into a canvas, never as HTML.
 */
export interface Gift {
  to: string;
  from: string;
  msg: string;
  date: string; // YYYY-MM-DD or ''
  mood: Mood;
}

export const MOODS: Mood[] = ['first', 'falling', 'still', 'missing', 'forever'];
export const LIMITS = { name: 24, msg: 90 } as const;

// control characters, zero-width and bidi override characters (used for spoofing)
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;
const ANGLE = /[<>]/g;

const clip = (s: string, max: number) => Array.from(s).slice(0, max).join('');

function clean(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return clip(raw.normalize('NFC').replace(INVISIBLE, '').replace(ANGLE, '').replace(/\s+/g, ' ').trim(), max);
}

/** Names: letters, combining marks, spaces, hyphens, apostrophes and dots. */
export function cleanName(raw: unknown): string {
  const letters = clean(raw, LIMITS.name * 2).replace(/[^\p{L}\p{M} .'’-]/gu, '').replace(/\s+/g, ' ').trim();
  return clip(letters, LIMITS.name).trim();
}

/** Messages: letters, numbers, punctuation, spaces and a few gentle symbols. */
export function cleanMessage(raw: unknown): string {
  return clip(clean(raw, LIMITS.msg * 2).replace(/[^\p{L}\p{M}\p{N}\p{P}\p{Zs}♡♥✦✧★☆~+=^]/gu, '').trim(), LIMITS.msg);
}

export function cleanDate(raw: unknown): string {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return '';
  const [y, m, d] = raw.split('-').map(Number);
  if (y < 1900 || y > 2100) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return '';
  return raw;
}

export function cleanMood(raw: unknown): Mood {
  return MOODS.includes(raw as Mood) ? (raw as Mood) : 'still';
}

export function sanitize(g: Partial<Record<keyof Gift, unknown>>): Gift | null {
  const gift: Gift = {
    to: cleanName(g.to),
    from: cleanName(g.from),
    msg: cleanMessage(g.msg),
    date: cleanDate(g.date),
    mood: cleanMood(g.mood),
  };
  return gift.to ? gift : null;
}

export function giftFromHash(hash: string): Gift | null {
  if (!hash || hash.length < 4 || hash.length > 2000) return null;
  try {
    const p = new URLSearchParams(hash.replace(/^#/, ''));
    if (!p.has('to')) return null;
    return sanitize({ to: p.get('to'), from: p.get('from'), msg: p.get('msg'), date: p.get('date'), mood: p.get('mood') });
  } catch {
    return null;
  }
}

export function giftToHash(g: Gift): string {
  const p = new URLSearchParams();
  p.set('to', g.to);
  if (g.from) p.set('from', g.from);
  if (g.msg) p.set('msg', g.msg);
  if (g.date) p.set('date', g.date);
  p.set('mood', g.mood);
  return '#' + p.toString();
}

let baseOverride: string | null = null;
/** Capture mode shows the public address instead of the local preview server. */
export function setGiftBase(url: string | null): void {
  baseOverride = url;
}

/** Absolute share link on the current origin + path (never includes any query string). */
export function giftUrl(g: Gift, base = baseOverride ?? location.origin + location.pathname): string {
  return base + giftToHash(g);
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export function prettyDate(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function finalLine(g: Gift | null): string {
  if (!g) return 'and after all this time, you still give me butterflies.';
  const n = g.to;
  switch (g.mood) {
    case 'first': return `${n}, you give me butterflies.`;
    case 'falling': return `${n}, i'm falling for you. you give me butterflies.`;
    case 'missing': return `${n}, even from far away, you give me butterflies.`;
    case 'forever': return `${n}, in every universe, you'd still give me butterflies.`;
    default: return `${n}, you still give me butterflies.`;
  }
}

/** Phrases woven into the butterfly itself. */
export function personalPhrases(g: Gift | null): string[] {
  if (!g) return [];
  const out = [`for ${g.to}`, `${g.to}, you give me butterflies`];
  if (g.msg) out.push(g.msg);
  if (g.date) out.push(prettyDate(g.date));
  return out;
}
