// The end-to-end example of TanStack Query's own hooks beside runes, in every mode.
import type { Page } from '@playwright/test';
import { expect, test } from './page';

async function open(page: Page) {
  await page.goto('/query-hooks');
  await expect(page.getByRole('listitem')).toHaveText(['Write', 'Test']);
}

test('the key follows $state, and a $derived filters the data', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'showing all' }).click();
  await expect(page.getByRole('listitem')).toHaveText(['Write']);

  await page.getByRole('button', { name: 'showing open' }).click();
  await page.getByLabel('Search').fill('te');
  await expect(page.getByRole('listitem')).toHaveText(['Write', 'Test']);
  await page.getByLabel('Search').fill('tes');
  await expect(page.getByRole('listitem')).toHaveText(['Test']);
});

test('a mutation gets a snapshot, and the list is fetched again', async ({ page }) => {
  await open(page);
  await page.getByLabel('New todo').fill('Ship');
  await page.getByRole('button', { name: 'Add' }).click();

  await expect(page.getByRole('listitem')).toHaveText(['Write', 'Test', 'Ship']);
  await expect(page.getByLabel('New todo')).toHaveValue('');
  // Clearing the draft did not change what the mutation keeps.
  await expect(page.getByText('last added: Ship')).toBeVisible();
});

test('a query waits for state, and its data starts an editable draft', async ({ page }) => {
  await open(page);
  await expect(page.getByText('Pick a todo')).toBeVisible();

  await page.getByRole('button', { name: 'Write' }).click();
  const title = page.getByLabel('Title');
  await expect(title).toHaveValue('Write');
  const save = page.getByRole('button', { name: 'Save' });
  await expect(save).toBeDisabled();

  await title.fill('Write more');
  await save.click();
  await expect(page.getByRole('listitem').first()).toHaveText('Write more');
  await expect(save).toBeDisabled();

  // Another todo starts the draft over.
  await page.getByRole('button', { name: 'Test' }).click();
  await expect(title).toHaveValue('Test');
});
