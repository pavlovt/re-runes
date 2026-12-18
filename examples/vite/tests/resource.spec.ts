// `resource`: a fetch that follows shared state, with a cache, and a write as a plain function.
import type { Page } from '@playwright/test';
import { expect, test } from './page';

async function open(page: Page) {
  await page.goto('/resource');
  await expect(page.getByTestId('status')).toHaveText('ready');
}

const fetches = (page: Page) => page.evaluate(() => window.resourceFetches ?? 0);

test('shows the list and fetches again for another filter', async ({ page }) => {
  await page.goto('/resource');
  await expect(page.getByTestId('status')).toHaveText('ready');
  const todos = page.getByTestId('todos');
  await expect(todos.getByRole('listitem')).toHaveText(['Write', 'Test']);

  await page.getByRole('button', { name: 'showing all' }).click();
  await expect(todos.getByRole('listitem')).toHaveText(['Write']);
  await expect(page.getByTestId('status')).toHaveText('ready');
  expect(await fetches(page)).toBe(2);
});

test('going back to an earlier filter shows its list from the cache', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'showing all' }).click();
  await expect(page.getByTestId('todos').getByRole('listitem')).toHaveText(['Write']);
  const before = await fetches(page);

  await page.getByRole('button', { name: 'showing open' }).click();
  // At once, with no loading state in between, and no request: it is fresh.
  await expect(page.getByTestId('todos').getByRole('listitem')).toHaveText(['Write', 'Test']);
  await expect(page.getByTestId('status')).toHaveText('ready');
  expect(await fetches(page)).toBe(before);
});

test('reload fetches again for the same filter', async ({ page }) => {
  await open(page);
  const before = await fetches(page);
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect.poll(() => fetches(page)).toBe(before + 1);
  await expect(page.getByTestId('status')).toHaveText('ready');
});

test('a write shows at once, then the lists are fetched again', async ({ page }) => {
  await open(page);
  await page.getByLabel('New todo').fill('Ship');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByTestId('todos').getByRole('listitem')).toHaveText(['Write', 'Test', 'Ship']);
  await expect(page.getByLabel('New todo')).toHaveValue('');
  // The server's answer replaces the one that was shown: the same titles.
  await expect.poll(() => fetches(page)).toBe(2);
  await expect(page.getByTestId('status')).toHaveText('ready');
  await expect(page.getByTestId('todos').getByRole('listitem')).toHaveText(['Write', 'Test', 'Ship']);
});
