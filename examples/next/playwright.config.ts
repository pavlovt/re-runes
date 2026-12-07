import { defineConfig, devices } from '@playwright/test';

// Each bundler, in dev and in a production build, each with its own port and
// output folder.
const MODES = {
  'turbo-dev': 3101,
  'webpack-dev': 3102,
  'turbo-prod': 3103,
  'webpack-prod': 3104,
};

export default defineConfig({
  testDir: 'tests',
  // The dev tests edit source files, which every running dev server sees.
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 30_000 },
  forbidOnly: !!process.env.CI,
  projects: Object.entries(MODES).map(([name, port]) => ({
    name,
    testIgnore: name.endsWith('dev') ? 'build.spec.ts' : 'dev.spec.ts',
    use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${port}` },
  })),
  webServer: Object.entries(MODES).map(([name, port]) => {
    const bundler = name.startsWith('webpack') ? '--webpack' : '';
    return {
      command: name.endsWith('dev')
        ? `npx next dev ${bundler} -p ${port}`
        : `npx next build ${bundler} && npx next start -p ${port}`,
      url: `http://localhost:${port}`,
      env: { NEXT_DIST_DIR: `.next-${name}`, NEXT_TELEMETRY_DISABLED: '1' },
      timeout: 300_000,
      reuseExistingServer: false,
    };
  }),
});
