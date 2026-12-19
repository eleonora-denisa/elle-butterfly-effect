import { test, expect } from '@playwright/test';
import { open, formed, info } from './helpers';

const sizes = [
  [390, 844],
  [430, 932],
  [768, 1024],
  [1440, 900],
  [1920, 1080],
] as const;

for (const [w, h] of sizes) {
  test(`layout ${w}×${h}: whole butterfly in frame, UI inside the viewport`, async ({ browser }) => {
    const touch = w < 800;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = await open(page);
    await formed(page);
    await page.waitForTimeout(1200);
    // wing tips, tails and antennae all project inside the canvas
    const pts = await page.evaluate(() => [[-3.6, 1.6], [3.6, 1.6], [-1.6, -2.9], [1.6, -2.9], [0, 2.7]].map(([x, y]) => window.__exp.localToScreen(x, y)));
    for (const p of pts) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(w);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(h);
    }
    // nothing scrolls and every visible control is inside the viewport
    expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([w, h]);
    // the quality control is intentionally hidden on phones (auto quality still runs)
    for (const id of w > 720 ? ['#sound', '#quality', '#replay', '#gift-open'] : ['#sound', '#replay', '#gift-open']) {
      const box = await page.locator(id).boundingBox();
      expect(box, id).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(w);
      expect(box!.y + box!.height).toBeLessThanOrEqual(h);
    }
    expect((await info(page)).instances).toBe(12000);
    await page.screenshot({ path: `test-results/layout-${w}x${h}.png` });
    expect(errors).toEqual([]);
    await ctx.close();
  });
}
