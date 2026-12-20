// The tests of the React compiler again, with the semicolons off the ends of the lines of each input.
import { vi } from 'vitest';

vi.mock('../../src/transform', async (original) => {
  const real = await original<typeof import('../../src/transform')>();
  const { withTwin } = await import('../../../transform/test/no-semicolons.ts');
  return { ...real, transform: withTwin(real.transform, /once for each function/) };
});

for (const name of ['effects', 'errors', 'inspect', 'module-run', 'options', 'reactivity', 'rewrite', 'sourcemap', 'tracking', 'writable-derived']) {
  await import(`./${name}.test.ts`);
}
