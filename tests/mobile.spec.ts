import { test, expect } from '@playwright/test';
import { open, info, waitChapter, bodyAt, localAt } from './helpers';

test('touch: tap to begin, tap a wing to read, drag to turn, tap the body to release', async ({ page }) => {
  const errors = await open(page);
  const vp = page.viewportSize()!;
  await page.touchscreen.tap(vp.width / 2, vp.height / 2);
  await waitChapter(page, 'explore', 40_000);
  const p = await localAt(page, 1.5, 1.0);
  await page.touchscreen.tap(p.x, p.y);
  await expect(page.locator('#phrase')).toHaveClass(/is-on/);
  // a real touch drag (CDP) turns the butterfly without scrolling the page
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 400 }] });
  const before = await localAt(page, 3.2, 1.6);
  await touch('touchStart', 120);
  for (let x = 130; x <= 300; x += 10) await touch('touchMove', x);
  await touch('touchEnd', 300);
  await page.waitForTimeout(300);
  const after = await localAt(page, 3.2, 1.6);
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(5);
  await page.waitForTimeout(1500); // let the turn settle back before aiming at the body
  expect(await page.evaluate(() => scrollY)).toBe(0);
  const b = await bodyAt(page);
  await page.touchscreen.tap(b.x, b.y);
  await waitChapter(page, /release|swarm|heart/);
  await waitChapter(page, 'heart', 30_000);
  await expect(page.locator('#finale')).toBeVisible({ timeout: 10_000 });
  expect((await info(page)).instances).toBe(12000);
  expect(errors).toEqual([]);
});

test('touch: the gift panel is usable on a phone', async ({ page }) => {
  await open(page);
  await page.locator('#gift-open').tap();
  await page.locator('#g-to').fill('Deni');
  const box = await page.locator('#gift').boundingBox();
  const vp = page.viewportSize()!;
  expect(box!.width).toBeLessThanOrEqual(vp.width);
  await page.locator('#g-preview').tap();
  await expect(page.locator('#gift')).toBeHidden();
  expect((await info(page)).personal).toBeGreaterThan(0);
});
