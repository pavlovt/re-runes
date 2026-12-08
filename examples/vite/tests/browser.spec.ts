// Values from the browser: media queries and the window's size and connection.
import { expect, test } from './page';

test('follow the browser', async ({ page, context }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/browser');
  await expect(page.getByTestId('layout')).toHaveText('wide');
  await expect(page.getByTestId('width')).toHaveText('width 800');
  await expect(page.getByTestId('theme')).toHaveText('light');

  await page.setViewportSize({ width: 400, height: 600 });
  await expect(page.getByTestId('layout')).toHaveText('narrow');
  await expect(page.getByTestId('width')).toHaveText('width 400');

  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.getByTestId('theme')).toHaveText('dark');

  await context.setOffline(true);
  await expect(page.getByTestId('online')).toHaveText('offline');
  await context.setOffline(false);
  await expect(page.getByTestId('online')).toHaveText('online');
});
