import { expect, test, type Page } from '@playwright/test';

// Errors and warnings of the page: none are expected, hydration mismatches included.
function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`);
  });
  return problems;
}

test('resource: follows shared state, and keeps an answer per filter', async ({ page }) => {
  const problems = watchConsole(page);
  const fetches = () => page.evaluate(() => (window as any).resourceFetches ?? 0);
  await page.goto('/');
  await page.waitForSelector('body[data-ready]');
  // The server rendered it as loading and did not ask; the browser asks once after hydration.
  await expect(page.locator('#res-status')).toHaveText('ready');
  await expect(page.locator('#res-list li')).toHaveText(['Write', 'Test']);
  expect(await fetches()).toBe(1);

  await page.click('#res-filter');
  await expect(page.locator('#res-list li')).toHaveText(['Write']);
  await expect(page.locator('#res-status')).toHaveText('ready');
  expect(await fetches()).toBe(2);

  // Back to the first filter: its list shows from the cache, with no request.
  await page.click('#res-filter');
  await expect(page.locator('#res-list li')).toHaveText(['Write', 'Test']);
  await expect(page.locator('#res-status')).toHaveText('ready');
  expect(await fetches()).toBe(2);

  await page.click('#res-reload');
  await expect.poll(fetches).toBe(3);
  await expect(page.locator('#res-status')).toHaveText('ready');
  expect(problems).toEqual([]);
});
