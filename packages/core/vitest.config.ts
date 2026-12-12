import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/*.test.ts', 'test/conformance/*.test.ts'],
    environment: 'node',
    // For the garbage collection tests.
    execArgv: ['--expose-gc'],
  },
});
