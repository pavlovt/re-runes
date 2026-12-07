import { expect, test } from 'vitest';

test('every public entry can be imported', async () => {
  for (const entry of ['index', 'internal', 'next', 'vite']) {
    await expect(import(`../src/${entry}.ts`)).resolves.toBeDefined();
  }
});
