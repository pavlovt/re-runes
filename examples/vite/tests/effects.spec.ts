// $effect in a real Vite app, in every mode.
import type { Page } from '@playwright/test';
import { expect, test } from './page';

async function open(page: Page) {
  await page.goto('/effects');
  // An effect sets this, so by now the page responds.
  await expect(page).toHaveTitle('count 0');
}

const titleRuns = (page: Page) => page.evaluate(() => window.titleRuns);
const beats = (page: Page) => page.evaluate(() => window.beats ?? 0);

test('an effect runs again for what it reads, and only for that', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'count 0' }).click();
  await expect(page).toHaveTitle('count 1');

  const runs = await titleRuns(page);
  await page.getByRole('button', { name: 'other 0' }).click();
  await expect(page.getByRole('button', { name: 'other 1' })).toBeVisible();
  expect(await titleRuns(page)).toBe(runs);
});

test('an effect of a factory stops when its component goes', async ({ page }) => {
  await open(page);
  await expect.poll(async () => Number(await page.getByTestId('ticks').textContent())).toBeGreaterThan(2);
  await page.getByRole('button', { name: 'Stop the clock' }).click();
  await expect(page.getByTestId('ticks')).toHaveCount(0);

  const before = await beats(page);
  await page.waitForTimeout(300);
  expect(await beats(page)).toBe(before);
});

test('$effect.root in a module follows shared state', async ({ page }) => {
  await open(page);
  const stored = () => page.evaluate(() => localStorage.getItem('cart-count'));
  await expect.poll(stored).toBe('2');
  await page.getByRole('button', { name: 'Add to cart (2)' }).click();
  await expect.poll(stored).toBe('3');
});

test('an effect that loops is stopped with a message that says why', async ({ page, errors }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start a loop' }).click();
  await expect(page.getByTestId('caught')).toContainText('keeps re-running');
  // React reports the caught error to the console; nothing else may be there.
  await expect.poll(() => errors.length).toBeGreaterThan(0);
  expect(errors.filter((error) => !error.includes('keeps re-running'))).toEqual([]);
  errors.length = 0;
});
