import { expect, type Page } from '@playwright/test';

export interface Info {
  instances: number;
  instanceAttributeCount: number;
  stats: { total: number; byRegion: Record<string, number> };
  uniquePhrases: number;
  chapter: string;
  quality: string;
  minis: number;
  fps: number;
  dpr: number;
  drawCalls: number;
  dissolve: number;
  heart: number;
  heartbeat: boolean;
  personal: number;
  mood: string;
}

interface Exp {
  chapter: string;
  bodyScreen(): { x: number; y: number };
  localToScreen(x: number, y: number, z?: number): { x: number; y: number };
  release(d?: number): void;
  gatherHeart(d?: number): void;
}

declare global {
  interface Window {
    __butterfly: () => Info;
    __exp: Exp;
  }
}

/** Open the page, collect console errors, wait for the experience. */
export async function open(page: Page, query = '') {
  const errors: string[] = [];
  page.on('console', (m) => {
    // Chromium's own GPU stall warnings are not page errors
    if (m.type() === 'error' && !/GL Driver Message|GPU stall/.test(m.text())) errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`./${query}`);
  await page.waitForFunction(() => typeof window.__butterfly === 'function', null, { timeout: 30_000 });
  return errors;
}

export const info = (page: Page) => page.evaluate(() => window.__butterfly());
export const chapter = (page: Page) => page.evaluate(() => window.__butterfly().chapter);

export async function waitChapter(page: Page, name: string | RegExp, timeout = 30_000) {
  await expect.poll(() => chapter(page), { timeout }).toMatch(name);
}

/** Skip the intro and wait until the butterfly is fully formed. */
export async function formed(page: Page) {
  await page.keyboard.press('Escape');
  await waitChapter(page, 'explore');
}

export const bodyAt = (page: Page) => page.evaluate(() => window.__exp.bodyScreen());
export const localAt = (page: Page, x: number, y: number) => page.evaluate(([a, b]) => window.__exp.localToScreen(a, b), [x, y]);
