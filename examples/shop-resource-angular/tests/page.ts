// What the specs share: a test that fails on any browser error, and what the server was asked.
import { test as base, expect, type Page } from '@playwright/test';

export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        // The example has no icon.
        if (!['error', 'warning'].includes(message.type()) || message.location().url.endsWith('/favicon.ico')) return;
        errors.push(message.text());
      });
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

/** How many requests of this kind (for example "GET /api/products") the page has sent. */
export const requests = (page: Page, request: string) =>
  page.evaluate((wanted) => window.requests.filter((r) => r === wanted).length, request);

export { expect };
