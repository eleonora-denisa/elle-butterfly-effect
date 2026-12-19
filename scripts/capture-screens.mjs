#!/usr/bin/env node
/**
 * Real screenshots of the running build for the README, the Open Graph card and the still fallback.
 *
 *   npm run build && npm run preview   # then, in another terminal:
 *   npm run capture
 *
 * Writes docs/*.jpg, public/og-image.jpg and public/fallback.jpg. Nothing here is mocked: every
 * image is a screenshot of the live WebGL page.
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const url = process.env.URL ?? 'http://127.0.0.1:4174/';
const gpu = process.platform === 'darwin' ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : [];
const browser = await chromium.launch({ args: gpu });
mkdirSync('docs', { recursive: true });

async function page(w, h, query = '', opts = {}) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: opts.dpr ?? 1, hasTouch: !!opts.touch, isMobile: !!opts.touch });
  await p.goto(`${url}${query}`);
  await p.waitForFunction(() => typeof window.__butterfly === 'function');
  return p;
}
const until = (p, ch) => p.waitForFunction((c) => window.__butterfly().chapter === c, ch, { timeout: 40000 });
const settle = (p, ms) => p.waitForTimeout(ms);
const shot = (p, path, q = 88) => p.screenshot({ path, type: 'jpeg', quality: q });
// art-only stills: no caption still fading out at the bottom
const quietCaption = (p) => p.evaluate(() => document.getElementById('caption').style.setProperty('display', 'none')).then(() => settle(p, 100));
const quiet = (p) => p.evaluate(() => document.body.classList.add('hint-done'));

// desktop: formed butterfly with the UI
{
  const p = await page(1440, 900, '?quality=high');
  await p.keyboard.press('Escape');
  await until(p, 'explore');
  await settle(p, 6500);
  await quiet(p);
  await shot(p, 'docs/desktop.jpg');
  // close-up: the words are readable
  const c = await p.evaluate(() => window.__exp.localToScreen(1.35, 1.05));
  await p.mouse.move(c.x, c.y);
  for (let i = 0; i < 9; i++) {
    await p.mouse.wheel(0, -320);
    await settle(p, 90);
  }
  await settle(p, 1600);
  await p.evaluate(() => document.body.classList.add('present'));
  await shot(p, 'docs/close-up.jpg');
  await p.evaluate(() => document.body.classList.remove('present'));
  await p.keyboard.press('Escape');
  await settle(p, 1200);
  // release → swarm → heart
  const b = await p.evaluate(() => window.__exp.bodyScreen());
  await p.mouse.click(b.x, b.y);
  await p.mouse.move(1300, 120);
  await settle(p, 2600);
  await shot(p, 'docs/swarm.jpg');
  await until(p, 'heart');
  await settle(p, 3800);
  await shot(p, 'docs/heart.jpg');
  await p.close();
}

// personalization panel
{
  const p = await page(1440, 900, '?quality=high&skip');
  await until(p, 'explore');
  await settle(p, 1500);
  await p.click('#gift-open');
  await p.fill('#g-to', 'alex');
  await p.fill('#g-msg', 'you make ordinary days feel like summer');
  await p.click('label:has-text("in every universe"), label:has-text("forever")');
  await settle(p, 600);
  await shot(p, 'docs/gift.jpg');
  await p.close();
}

// phone portrait
{
  const p = await page(390, 844, '?quality=high', { dpr: 2, touch: true });
  await p.keyboard.press('Escape');
  await until(p, 'explore');
  await settle(p, 6500);
  await quiet(p);
  await shot(p, 'docs/mobile.jpg', 84);
  await p.close();
}

// Open Graph card and the WebGL-less fallback still (art only)
{
  const p = await page(1200, 630, '?quality=high&present');
  await p.keyboard.press('Escape');
  await until(p, 'explore');
  await settle(p, 5000);
  await quietCaption(p);
  await shot(p, 'public/og-image.jpg', 86);
  await p.close();
  const f = await page(1600, 1000, '?quality=high&present');
  await f.keyboard.press('Escape');
  await until(f, 'explore');
  await settle(f, 5000);
  await quietCaption(f);
  await shot(f, 'public/fallback.jpg', 80);
  await f.close();
}

await browser.close();
console.log('wrote docs/*.jpg, public/og-image.jpg, public/fallback.jpg');
