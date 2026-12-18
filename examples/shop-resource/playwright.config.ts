import { defineConfig, devices } from '@playwright/test';

// The dev server and a production build, each on its own port.
const MODES = {
  dev: { port: 3601, command: 'npx vite --port 3601 --strictPort' },
  prod: { port: 3602, command: 'npx vite build && npx vite preview --port 3602 --strictPort' },
};

export default defineConfig({
  testDir: 'tests',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 30_000 },
  forbidOnly: !!process.env.CI,
  projects: Object.entries(MODES).map(([name, { port }]) => ({
    name,
    use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${port}` },
  })),
  webServer: Object.values(MODES).map(({ port, command }) => ({
    command,
    url: `http://localhost:${port}`,
    timeout: 300_000,
    reuseExistingServer: false,
  })),
});
