import { describe, expect, it } from 'vitest';
import { deep } from '../src/internal.ts';

const gc = (globalThis as { gc?: () => void }).gc;

describe('deep()', () => {
  // Outside an injection context nothing stops the effect that deep() starts. It is held only through
  // the object that it follows, so it must go with it.
  it.skipIf(!gc)('lets go of an object that nothing uses any more, with its effect', async () => {
    const seen: WeakRef<object>[] = [];
    const make = () => {
      for (let i = 0; i < 200; i++) seen.push(new WeakRef(deep({ i, nested: { list: [i] } })));
    };
    make();
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      gc!();
    }
    expect(seen.filter((ref) => ref.deref() !== undefined).length).toBe(0);
  });
});
