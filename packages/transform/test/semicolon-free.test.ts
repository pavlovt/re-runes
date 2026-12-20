// The tests of the compiler again, with the semicolons off the ends of the lines of each input.
import { vi } from 'vitest';

vi.mock('../src/index.ts', async (original) => {
  const real = await original<typeof import('../src/index.ts')>();
  const { withTwin } = await import('./no-semicolons.ts');
  return { ...real, transform: withTwin(real.transform) };
});

await import('./transform.test.ts');
