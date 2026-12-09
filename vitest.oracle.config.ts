import { defineConfig } from 'vitest/config';

// For `oracle-gaps`, which does not run test.projects. See vitest.config.ts for the suite.
export default defineConfig({
  test: { include: ['test/*.oracle.test.ts'], environment: 'node' },
});
