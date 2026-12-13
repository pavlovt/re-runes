// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { computed, effect, signal } from '../src/graph';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('$inspect.trace', () => {
  test('closes its group even when describing a source throws', async () => {
    const { trace } = await import('../src/inspect');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const open = vi.spyOn(console, 'groupCollapsed').mockImplementation(() => {});
    const close = vi.spyOn(console, 'groupEnd').mockImplementation(() => {});
    const s = signal(0);
    const d = computed(() => {
      if (s.get() > 0) throw new Error('boom');
      return 1;
    });
    effect(() => {
      trace('t');
      try {
        d.get();
      } catch {}
    });
    expect(() => s.set(1)).not.toThrow();
    expect(open).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('dev guard', () => {
  test('works where process is not defined', async () => {
    const { inspect } = await import('../src/inspect');
    vi.stubGlobal('process', undefined);
    const log = vi.fn();
    expect(() => inspect(() => [1], log)).not.toThrow();
    expect(log).toHaveBeenCalledWith('init', 1);
  });

  test('is checked when called, and off in production', async () => {
    const { inspect } = await import('../src/inspect');
    const log = vi.fn();
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      inspect(() => [1], log);
    } finally {
      process.env.NODE_ENV = before;
    }
    expect(log).not.toHaveBeenCalled();
  });
});
