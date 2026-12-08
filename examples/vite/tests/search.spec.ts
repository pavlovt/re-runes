// State in the URL: a link, a reload, Back and Forward.
import { expect, test } from './page';

test('state in the URL', async ({ page }) => {
  await page.goto('/search?page=3');
  await expect(page.getByTestId('page')).toHaveText('page 3');
  await expect(page.getByTestId('sort')).toHaveText('sort name');

  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByTestId('page')).toHaveText('page 4');
  await expect(page).toHaveURL(/\/search\?page=4$/);

  await page.getByRole('button', { name: 'Toggle sort' }).click();
  await expect(page).toHaveURL(/\/search\?page=4&sort=date$/);

  await page.reload();
  await expect(page.getByTestId('page')).toHaveText('page 4');
  await expect(page.getByTestId('sort')).toHaveText('sort date');

  // Back and Forward: the page is pushed, the sort replaced.
  await page.goBack();
  await expect(page.getByTestId('page')).toHaveText('page 3');
  await page.goForward();
  await expect(page.getByTestId('page')).toHaveText('page 4');

  // Back to the default leaves it out of the URL.
  await page.getByRole('button', { name: 'Toggle sort' }).click();
  await expect(page).toHaveURL(/\/search\?page=4$/);
});
