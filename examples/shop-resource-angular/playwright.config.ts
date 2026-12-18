import { defineConfig, devices } from '@playwright/test';

// The dev server, and a production build that a server renders and the browser hydrates.
const MODES = {
  dev: { port: 3901, command: 'npx ng serve --port 3901' },
  prod: { port: 3902, command: 'npx ng build && node dist/example/server/server.mjs' },
};

export default defineConfig({
  testDir: 'tests',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 30_000 },
  forbidOnly: !!process.env['CI'],
  projects: Object.entries(MODES).map(([name, { port }]) => ({
    name,
    use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${port}` },
  })),
  webServer: Object.entries(MODES).map(([name, { port, command }]) => ({
    command,
    url: `http://localhost:${port}`,
    timeout: 300_000,
    reuseExistingServer: false,
    // The production server reads these: the port, and the host it may answer to.
    env: { PORT: String(port), NG_ALLOWED_HOSTS: 'localhost', ...(name === 'dev' ? {} : {}) } as Record<string, string>,
  })),
});
