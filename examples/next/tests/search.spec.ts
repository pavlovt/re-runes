// State in the URL through the App Router: server-rendered, a reload, Back and Forward.
import { expect, test } from './page';

test('the server renders what the URL has', async ({ request }) => {
  const html = await (await request.get('/search?page=3&sort=date')).text();
  const text = html.replace(/<!-- -->/g, '');
  expect(text).toContain('server page 3');
  expect(text).toContain('page 3');
  expect(text).toContain('sort date');
});

test('state in the URL', async ({ page }) => {
  await page.goto('/search?page=3');
  await expect(page.getByTestId('page')).toHaveText('page 3');
  await expect(page.getByTestId('server')).toHaveText('server page 3');

  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByTestId('page')).toHaveText('page 4');
  await expect(page).toHaveURL(/\/search\?page=4$/);
  // The Server Component gets the new parameters too.
  await expect(page.getByTestId('server')).toHaveText('server page 4');

  await page.getByRole('button', { name: 'Toggle sort' }).click();
  await expect(page).toHaveURL(/\/search\?page=4&sort=date$/);

  await page.reload();
  await expect(page.getByTestId('page')).toHaveText('page 4');
  await expect(page.getByTestId('sort')).toHaveText('sort date');

  await page.goBack();
  await expect(page.getByTestId('page')).toHaveText('page 3');
  await page.goForward();
  await expect(page.getByTestId('page')).toHaveText('page 4');

  await page.getByRole('button', { name: 'Toggle sort' }).click();
  await expect(page).toHaveURL(/\/search\?page=4$/);
});
