// Graceful fallback when React internals are absent: withRunes keeps a balanced renderDepth stack.
import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.doUnmock('react');
  vi.resetModules();
});

test('falls back to balanced renderDepth stack in withRunes when React internals are missing', async () => {
  vi.resetModules();
  vi.doMock('react', async () => {
    const actual = await vi.importActual<typeof import('react')>('react');
    const copy = { ...actual };
    delete (copy as Record<string, unknown>)
      .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    return { ...copy, default: copy };
  });

  const { proxy, snapshotMode } = await import('@re-runes/core');
  const { withRunes } = await import('../src/react/runes');

  const shared = proxy({ inner: { n: 0 } });
  const seen: boolean[] = [];

  const ok = withRunes(() => {
    seen.push(snapshotMode());
    expect(Object.isFrozen(shared.inner)).toBe(true);
    return snapshotMode();
  });
  expect(ok()).toBe(true);
  expect(seen).toEqual([true]);
  expect(snapshotMode()).toBe(false);

  const failing = withRunes(() => {
    expect(snapshotMode()).toBe(true);
    throw new Error('boom');
  });
  expect(() => failing()).toThrow('boom');
  // Balanced finally restores renderDepth to 0 after throw.
  expect(snapshotMode()).toBe(false);
  expect(Object.isFrozen(shared.inner)).toBe(false);
  expect(() => {
    shared.inner.n = 1;
  }).not.toThrow();
  // The imports above load React and the runtime again, which is slow on a busy disk.
}, 30_000);
