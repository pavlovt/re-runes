// TanStack Query beside runes, and through @re-runes/react/query, in every mode.
import type { Page } from '@playwright/test';
import { expect, test } from './page';

async function open(page: Page) {
  await page.goto('/query');
  await expect(page.getByTestId('open')).toHaveText('1 open');
}

const fetches = (page: Page) => page.evaluate(() => window.fetches ?? 0);

test('a query key from $state fetches again when the state changes', async ({ page }) => {
  await open(page);
  const todos = page.getByTestId('todos');
  await expect(todos.getByRole('listitem')).toHaveText(['Write', 'Test']);

  await page.getByRole('button', { name: 'showing all' }).click();
  await expect(todos.getByRole('listitem')).toHaveText(['Write']);
  await expect(page.getByTestId('open')).toHaveText('1 open');
});

test('a mutation sends a snapshot of $state and the queries follow', async ({ page }) => {
  await open(page);
  await page.getByLabel('New todo').fill('Ship');
  await page.getByRole('button', { name: 'Add' }).click();

  await expect(page.getByTestId('todos').getByRole('listitem')).toHaveText(['Write', 'Test', 'Ship']);
  await expect(page.getByTestId('open')).toHaveText('2 open');
  await expect(page.getByLabel('New todo')).toHaveValue('');
  await expect(page.getByTestId('shared-count')).toHaveText('3 todos');
});

test('state started from query data can be edited and saved', async ({ page }) => {
  await open(page);
  const title = page.getByLabel('Title');
  await expect(title).toHaveValue('Write');
  await title.fill('Write more');
  await page.getByRole('button', { name: 'Rename' }).click();
  await expect(page.getByTestId('todos').getByRole('listitem').first()).toHaveText('Write more');
});

test('a createQuery in a rune file follows shared state, without a hook', async ({ page }) => {
  await open(page);
  const count = page.getByTestId('shared-count');
  await expect(count).toHaveText('2 todos');

  const before = await fetches(page);
  await page.getByRole('button', { name: 'shared all' }).click();
  await expect(page.getByRole('button', { name: 'shared open' })).toBeVisible();
  await expect(count).toHaveText('1 todos');
  expect(await fetches(page)).toBeGreaterThan(before);
});
