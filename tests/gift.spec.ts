import { test, expect } from '@playwright/test';
import { open, info, formed, waitChapter, bodyAt } from './helpers';

test('make a link, copy it, open it: the name comes back in the finale', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const errors = await open(page);
  await page.locator('#gift-open').click();
  await expect(page.locator('#gift')).toBeVisible();
  await page.fill('#g-to', 'Alex');
  await page.fill('#g-from', 'Sam');
  await page.fill('#g-msg', 'you make ordinary days feel like summer');
  await page.fill('#g-date', '2024-06-14');
  await page.locator('label:has-text("forever")').click();
  const link = await page.locator('#g-link').inputValue();
  expect(link).toContain('#to=Alex');
  expect(link).toContain('from=Sam');
  expect(link).toContain('mood=forever');
  expect(link).not.toContain('?');
  await page.locator('#g-copy').click();
  await expect(page.locator('#toast')).toContainText('link copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

  const other = await context.newPage();
  await open(other, link.slice(link.indexOf('#')));
  expect((await info(other)).mood).toBe('forever');
  expect((await info(other)).personal).toBeGreaterThan(0);
  await formed(other);
  const b = await bodyAt(other);
  await other.mouse.click(b.x, b.y);
  await waitChapter(other, 'heart', 30_000);
  await expect(other.locator('#finale-for')).toContainText(/alex/i);
  await expect(other.locator('#finale-line')).toContainText(/alex/i);
  await expect(other.locator('#finale-note')).toContainText('you make ordinary days feel like summer');
  expect(errors).toEqual([]);
});

test('preview applies without reload, reset clears everything', async ({ page }) => {
  await open(page);
  await page.locator('#gift-open').click();
  await page.fill('#g-to', 'Mila');
  await page.locator('#g-preview').click();
  await expect(page.locator('#gift')).toBeHidden();
  await expect.poll(() => page.evaluate(() => location.hash)).toContain('to=Mila');
  expect((await info(page)).personal).toBeGreaterThan(0);
  await page.locator('#gift-open').click();
  await page.locator('#g-reset').click();
  await expect(page.locator('#g-to')).toHaveValue('');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  expect((await info(page)).personal).toBe(0);
});

test('input is validated and rendered as text, never HTML', async ({ page }) => {
  const evil = '<img src=x onerror="window.__pwned=1">';
  const errors = await open(page, `#to=${encodeURIComponent(evil)}&msg=${encodeURIComponent('<script>window.__pwned=2</script>hi\u202Ethere')}&mood=nope&date=99999`);
  await formed(page);
  const b = await bodyAt(page);
  await page.mouse.click(b.x, b.y);
  await waitChapter(page, 'heart', 30_000);
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  expect(await page.locator('#finale img, #finale script').count()).toBe(0);
  const note = (await page.locator('#finale-note').textContent()) ?? '';
  expect(note).not.toContain('<');
  expect(note).not.toContain('\u202E');
  expect((await info(page)).mood).not.toBe('nope');
  expect(errors).toEqual([]);
});

test('the form needs a name and respects the length limits', async ({ page }) => {
  await open(page);
  await page.locator('#gift-open').click();
  await page.locator('#g-copy').click();
  await expect(page.locator('#gift-error')).not.toBeEmpty();
  await page.fill('#g-to', 'a'.repeat(60));
  expect((await page.locator('#g-to').inputValue()).length).toBeLessThanOrEqual(24);
  await page.fill('#g-msg', 'b'.repeat(200));
  expect((await page.locator('#g-msg').inputValue()).length).toBeLessThanOrEqual(90);
  await page.keyboard.press('Escape');
  await expect(page.locator('#gift')).toBeHidden();
});
