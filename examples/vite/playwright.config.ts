import { defineConfig, devices } from '@playwright/test';

// The dev server and a production build, each on its own port.
const MODES = {
  dev: { port: 3201, command: 'npx vite --port 3201 --strictPort' },
  prod: { port: 3202, command: 'npx vite build && npx vite preview --port 3202 --strictPort' },
};

export default defineConfig({
  testDir: 'tests',
  // The dev tests edit source files, which the dev server watches.
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 30_000 },
  forbidOnly: !!process.env.CI,
  projects: Object.entries(MODES).map(([name, { port }]) => ({
    name,
    testIgnore: name === 'dev' ? 'build.spec.ts' : 'dev.spec.ts',
    use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${port}` },
  })),
  webServer: Object.values(MODES).map(({ port, command }) => ({
    command,
    url: `http://localhost:${port}`,
    timeout: 300_000,
    reuseExistingServer: false,
  })),
});
