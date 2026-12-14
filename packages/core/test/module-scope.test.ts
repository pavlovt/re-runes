// A module that creates state when it is evaluated may be evaluated while a
// component renders: a bundler loads it when React resolves a reference to it.
import { beforeEach, describe, expect, test, vi } from 'vitest';

beforeEach(() => vi.resetModules());

/** A render check that says "rendering" until `done()`, set on a fresh copy of core. */
async function core(rendering: () => boolean) {
  const module = await import('../src/index');
  module.setRenderCheck(rendering);
  module.setWriteRenderCheck(rendering);
  return module;
}

describe('window values', () => {
  test('are created also when the module is first evaluated while a component renders', async () => {
    await core(() => true);
    const window = await import('../src/window');
    expect(window.innerWidth.current).toBeUndefined();
  });

  test('the render check is back in force afterwards', async () => {
    const { reactiveInstance } = await core(() => true);
    await import('../src/window');
    expect(() => reactiveInstance({})).toThrow('was called while a component was rendering');
  });
});

describe('moduleStart and moduleEnd', () => {
  test('state created between them is not created in a render', async () => {
    const { moduleStart, moduleEnd, reactiveInstance } = await core(() => true);
    moduleStart();
    try {
      expect(() => reactiveInstance({})).not.toThrow();
    } finally {
      moduleEnd();
    }
    expect(() => reactiveInstance({})).toThrow('was called while a component was rendering');
  });

  test('can be nested, and an extra end does nothing', async () => {
    const { moduleStart, moduleEnd, inModule } = await core(() => true);
    moduleStart();
    moduleStart();
    moduleEnd();
    expect(inModule()).toBe(true);
    moduleEnd();
    moduleEnd();
    expect(inModule()).toBe(false);
  });
});
