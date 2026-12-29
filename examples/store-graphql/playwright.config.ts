import { fileURLToPath } from 'node:url';
import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';

type Servers = Extract<PlaywrightTestConfig['webServer'], readonly unknown[]>;

// The dev server and a production build, each on its own port, with an API and a new database of its own.
const MODES = {
  dev: { port: 3611, api: 4611, command: 'npx vite --port 3611 --strictPort' },
  prod: { port: 3612, api: 4612, command: 'npx vite build && npx vite preview --port 3612 --strictPort' },
};

export default defineConfig({
  testDir: 'tests',
  // One after the other: the tests share one store, and one customer with one cart.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  use: { ...devices['Desktop Chrome'], channel: process.env.BROWSER_CHANNEL, trace: 'retain-on-failure' },
  projects: Object.entries(MODES).map(([name, { port }]) => ({ name, use: { baseURL: `http://localhost:${port}` } })),
  webServer: Object.entries(MODES).flatMap(([name, { port, api, command }]): Servers => [
    {
      command: 'node scripts/api.mjs',
      // Open when the database is migrated and filled.
      port: api,
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        PORT: String(api),
        APP_URL: `http://localhost:${port}`,
        // Playwright empties `test-results` before it starts the servers, so each run fills a new database.
        DATA_DIR: fileURLToPath(new URL(`test-results/database-${name}`, import.meta.url)),
      },
    },
    {
      command,
      url: `http://localhost:${port}`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: { STORE_API: `http://localhost:${api}` },
    },
  ]),
});
