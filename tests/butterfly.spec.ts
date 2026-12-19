import { test, expect } from '@playwright/test';
import { open, info, chapter, waitChapter, formed, bodyAt, localAt } from './helpers';

test('renders exactly 12,000 word instances in one draw call', async ({ page }) => {
  const errors = await open(page, '?quality=high');
  const i = await info(page);
  expect(i.instances).toBe(12000);
  expect(i.instanceAttributeCount).toBe(12000);
  expect(i.stats.total).toBe(12000);
  expect(i.uniquePhrases).toBeGreaterThan(150);
  expect(i.quality).toBe('high');
  expect(errors).toEqual([]);
});

test('intro → assembly → formed butterfly that keeps moving', async ({ page }) => {
  const errors = await open(page);
  expect(await chapter(page)).toBe('intro');
  await expect(page.locator('#caption')).toContainText(/it started with a feeling i couldn.t explain\./);
  await expect(page.locator('#touch')).toBeVisible();
  await page.locator('#touch').click();
  await waitChapter(page, /assemble|explore/);
  await waitChapter(page, 'explore', 40_000);
  await expect(page.locator('#caption')).toContainText('every little thing became a reason.');
  expect((await info(page)).fps).toBeGreaterThan(0);
  // the wings flap: two frames apart must differ
  const a = await page.locator('#stage').screenshot();
  await page.waitForTimeout(400);
  const b = await page.locator('#stage').screenshot();
  expect(a.equals(b)).toBe(false);
  expect(errors).toEqual([]);
});

test('skip button goes straight to the butterfly', async ({ page }) => {
  await open(page);
  await page.locator('#skip').click();
  await waitChapter(page, 'explore');
});

test('hovering and tapping the wings reveals a phrase', async ({ page }) => {
  const errors = await open(page, '?quality=high');
  await formed(page);
  const p = await localAt(page, 1.5, 1.0);
  await page.mouse.move(p.x - 40, p.y - 20);
  await page.mouse.move(p.x, p.y, { steps: 6 });
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('#phrase')).toHaveClass(/is-on/);
  expect((await page.locator('#phrase').textContent())!.trim().length).toBeGreaterThan(2);
  expect(await chapter(page)).toBe('explore'); // a wing tap never releases
  expect(errors).toEqual([]);
});

test('keyboard: Enter reads a phrase, H toggles heartbeat, arrows turn', async ({ page }) => {
  await open(page);
  await formed(page);
  await page.locator('#stage-focus').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#phrase')).toHaveClass(/is-on/);
  await page.keyboard.press('h');
  expect((await info(page)).heartbeat).toBe(true);
  await page.keyboard.press('h');
  expect((await info(page)).heartbeat).toBe(false);
  await page.keyboard.press('ArrowLeft');
  expect(await chapter(page)).toBe('explore');
});

test('touching the body releases the swarm, which gathers into a heart; replay reforms', async ({ page }) => {
  const errors = await open(page, '?quality=high');
  await formed(page);
  const b = await bodyAt(page);
  await page.mouse.click(b.x, b.y);
  await waitChapter(page, /release|swarm/);
  await expect.poll(async () => (await info(page)).dissolve, { timeout: 10_000 }).toBeGreaterThan(0.9);
  expect((await info(page)).minis).toBe(300);
  await waitChapter(page, 'heart', 30_000);
  await expect(page.locator('#finale')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#finale-line')).toContainText('you still give me butterflies');
  await expect(page.locator('#finale-sub')).toContainText('some feelings can only be coded.');
  await page.locator('#again').click();
  await waitChapter(page, 'explore', 30_000);
  expect((await info(page)).dissolve).toBeLessThan(0.05);
  expect(errors).toEqual([]);
});

test('release button and the replay control restart without reload', async ({ page }) => {
  await open(page);
  await formed(page);
  await expect(page.locator('#release')).toBeVisible({ timeout: 5000 });
  await page.locator('#release').click();
  await waitChapter(page, /release|swarm|heart/);
  const marker = await page.evaluate(() => ((window as unknown as { __mark: number }).__mark = 7));
  await page.locator('#replay').click();
  await waitChapter(page, /intro|assemble|explore/);
  expect(await page.evaluate(() => (window as unknown as { __mark: number }).__mark)).toBe(marker);
});

test('typing "love" reveals the hidden constellation', async ({ page }) => {
  await open(page);
  await formed(page);
  await page.keyboard.type('love');
  await expect(page.locator('#toast')).toContainText(/./, { timeout: 4000 });
});

test('sound is off by default and toggles', async ({ page }) => {
  await open(page);
  const s = page.locator('#sound');
  await expect(s).toHaveAttribute('aria-pressed', 'false');
  await s.click();
  await expect(s).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('m');
  await expect(s).toHaveAttribute('aria-pressed', 'false');
});

test('quality control cycles and keeps 12,000 words', async ({ page }) => {
  await open(page, '?quality=high');
  await page.locator('#quality').click();
  const i = await info(page);
  expect(i.instances).toBe(12000);
  expect(['auto', 'high', 'medium', 'low']).toContain(i.quality);
});

test('reduced motion: still assembles, gentler, and works', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = await open(page);
  await formed(page);
  const b = await bodyAt(page);
  await page.mouse.click(b.x, b.y);
  await waitChapter(page, 'heart', 30_000);
  expect(errors).toEqual([]);
  await ctx.close();
});

test('WebGL fallback is clearly a still image', async ({ page }) => {
  await page.goto('./?nowebgl');
  await expect(page.locator('#fallback')).toBeVisible();
  await expect(page.locator('body')).toHaveClass(/is-fallback/);
  await expect(page.locator('#fallback')).toContainText(/still|3D|WebGL/i);
  const img = page.locator('#fallback img');
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
});

test('every asset loads with relative paths (GitHub Pages sub-folder safe)', async ({ page }) => {
  const failed: string[] = [];
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
  await open(page);
  expect(failed).toEqual([]);
  for (const [path, type] of [['og-image.jpg', 'image/jpeg'], ['fallback.jpg', 'image/jpeg'], ['favicon.png', 'image/png'], ['assets/logo-e.webp', 'image/webp']]) {
    const r = await page.request.get(`./${path}`);
    expect(r.status(), path).toBe(200);
    expect(r.headers()['content-type'], path).toContain(type);
  }
  const html = await (await page.request.get('./')).text();
  expect(html).not.toMatch(/(src|href)="\/(?!\/)/);
});
