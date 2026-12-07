// What must work in every mode.
import { expect, open, test } from './page';

test('a component keeps its own state', async ({ page }) => {
  await open(page);
  await page.getByText('Clicked 0 times').click();
  await page.getByText('Clicked 1 times').click();
  await expect(page.getByText('Clicked 2 times')).toBeVisible();
});

test('shared state updates every component that reads it, also behind a barrel', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Add to cart (2)' }).click();
  await expect(page.getByRole('button', { name: 'Add to cart (3)' })).toBeVisible();
  await expect(page.getByTestId('total')).toHaveText('Items in cart: 3');
});

test('only the changed row of a memoized list renders again', async ({ page }) => {
  await open(page);
  const rows = page.locator('li');
  const renders = async (row: number) => Number(await rows.nth(row).getAttribute('data-renders'));
  const before = [await renders(0), await renders(1)];

  await rows.nth(0).getByRole('checkbox').click();
  await expect(rows.nth(0).getByRole('checkbox')).toBeChecked();
  await expect.poll(() => renders(0)).toBeGreaterThan(before[0]!);
  expect(await renders(1)).toBe(before[1]);
});

test('a Server Component reads shared state', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add to cart (2)' }).click();
  await expect(page.getByTestId('total')).toHaveText('Items in cart: 3');
  // The server has its own copy, which the browser does not change.
  await expect(page.getByTestId('server')).toHaveText('The server sees 2 items');
});

test('a route handler reads shared state', async ({ request }) => {
  const response = await request.get('/api/cart');
  expect(await response.json()).toEqual({ count: 2, items: ['apple', 'pear'] });
});
