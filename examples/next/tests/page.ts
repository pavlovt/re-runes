// What the specs share: a test that fails on any browser error, and `open`.
import { test as base, expect, type Page } from '@playwright/test';

export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        // A second copy of the package in the browser, which is a bug of the build, not of a page.
        if (message.text().includes('two copies of @re-runes')) errors.push(message.text());
        // The example has no icon.
        if (message.type() !== 'error' || message.location().url.endsWith('/favicon.ico')) return;
        errors.push(message.text());
      });
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

export async function open(page: Page) {
  await page.goto('/');
  // The rows get this from an effect, so by now the page responds.
  await expect(page.locator('li[data-renders]')).toHaveCount(2);
}

export { expect };
