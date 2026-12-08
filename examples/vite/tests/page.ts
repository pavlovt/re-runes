// What the specs share: a test that fails on any browser error, and `open`.
import { test as base, expect, type Page } from '@playwright/test';

export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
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
