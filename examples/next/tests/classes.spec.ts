// Classes with rune fields in a real Next app, in every mode.
import type { Page } from '@playwright/test';
import { expect, test } from './page';

async function open(page: Page) {
  await page.goto('/classes');
  // The rows get this from an effect, so by now the page responds.
  await expect(page.locator('li[data-renders]')).toHaveCount(2);
}

test('a field change updates what shows it, and only that row renders', async ({ page }) => {
  await open(page);
  const rows = page.locator('li');
  const renders = async (row: number) => Number(await rows.nth(row).getAttribute('data-renders'));
  const before = [await renders(0), await renders(1)];

  await rows.nth(0).getByRole('checkbox').click();
  await expect(rows.nth(0)).toHaveText('write (done)');
  await expect(rows.nth(0).getByRole('checkbox')).toBeChecked();
  await expect(page.getByTestId('open')).toHaveText('1 open');
  await expect.poll(() => renders(0)).toBeGreaterThan(before[0]!);
  expect(await renders(1)).toBe(before[1]);
  // The server has its own copy, which the browser does not change.
  await expect(page.getByTestId('server')).toHaveText('The server sees 2 open');
});

test('a method that adds to the list', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add a task' }).click();
  await expect(page.locator('li')).toHaveText(['write', 'test', 'task 3']);
  await expect(page.getByTestId('open')).toHaveText('3 open');
});

test('a component keeps its own instance', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'draft' }).click();
  await expect(page.getByRole('button', { name: 'draft (done)' })).toBeVisible();
});
