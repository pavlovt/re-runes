// The tests of the Angular compiler again, with the semicolons off the ends of the lines of each input.
import { vi } from 'vitest';

vi.mock('../src/transform.ts', async (original) => {
  const real = await original<typeof import('../src/transform.ts')>();
  const { withTwin } = await import('../../transform/test/no-semicolons.ts');
  return { ...real, transform: withTwin(real.transform) };
});

await import('./transform.test.ts');
