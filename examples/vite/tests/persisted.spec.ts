// Persisted state: kept over a reload, and followed from a second tab.
import { expect, test } from './page';

test('kept over a reload, and followed from a second tab', async ({ page, context }) => {
  await page.goto('/persisted');
  await expect(page.getByTestId('theme')).toHaveText('theme light');
  await page.getByRole('button', { name: 'Toggle theme' }).click();
  await page.getByRole('button', { name: 'Visit' }).click();
  await expect(page.getByTestId('theme')).toHaveText('theme dark');
  await expect(page.getByTestId('visits')).toHaveText('visits 1');

  // Written to localStorage, then read after the reload.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('prefs'))).toBe('{"theme":"dark","visits":1}');
  await page.reload();
  await expect(page.getByTestId('theme')).toHaveText('theme dark');
  await expect(page.getByTestId('visits')).toHaveText('visits 1');

  // A second tab of the same browser: its change reaches the first.
  const other = await context.newPage();
  await other.goto('/persisted');
  await expect(other.getByTestId('visits')).toHaveText('visits 1');
  await other.getByRole('button', { name: 'Visit' }).click();
  await expect(other.getByTestId('visits')).toHaveText('visits 2');
  await expect(page.getByTestId('visits')).toHaveText('visits 2');
  await other.getByRole('button', { name: 'Toggle theme' }).click();
  await expect(page.getByTestId('theme')).toHaveText('theme light');
});
