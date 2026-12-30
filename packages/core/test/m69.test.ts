// M69: two things that were left open before 1.0. `ReactiveMap` has `getOrInsert` and
// `getOrInsertComputed` on every engine and in its types, and `ReactiveValue` is exported.
import { afterEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { effect } from '../src/graph';
import { ReactiveMap, ReactiveValue } from '../src/reactivity';
import type * as shared from '../src/runes-reactivity';

function watching<T>(read: () => T): { seen: T[]; stop: () => void } {
  const seen: T[] = [];
  const stop = effect(() => void seen.push(read()));
  return { seen, stop };
}

afterEach(() => vi.unstubAllGlobals());

describe('ReactiveMap.getOrInsert', () => {
  test('sets a new key, which notifies as `set` does, and only reads one that is there', () => {
    const map = new ReactiveMap<string, number>();
    const { seen, stop } = watching(() => map.get('a'));
    const size = watching(() => map.size);
    expect(map.getOrInsert('a', 1)).toBe(1);
    expect(seen).toEqual([undefined, 1]);
    expect(size.seen).toEqual([0, 1]);
    expect(map.getOrInsert('a', 2)).toBe(1);
    expect(seen).toEqual([undefined, 1]);
    stop();
    size.stop();
  });

  test('is followed as `get` is', () => {
    const map = new ReactiveMap<string, number>([['a', 1]]);
    const { seen, stop } = watching(() => map.getOrInsert('a', 0));
    map.set('a', 5);
    expect(seen).toEqual([1, 5]);
    stop();
  });

  test('getOrInsertComputed calls the function for a new key only, with the key', () => {
    const map = new ReactiveMap<string, string>();
    const make = vi.fn((key: string) => key + '!');
    expect(map.getOrInsertComputed('a', make)).toBe('a!');
    expect(map.getOrInsertComputed('a', make)).toBe('a!');
    expect(make).toHaveBeenCalledTimes(1);
    expect(make).toHaveBeenCalledWith('a');
  });

  test('is there on an engine whose Map has none', () => {
    const proto = Map.prototype as unknown as Record<string, unknown>;
    const saved = { one: proto.getOrInsert, two: proto.getOrInsertComputed };
    delete proto.getOrInsert;
    delete proto.getOrInsertComputed;
    try {
      const map = new ReactiveMap<string, number>();
      expect(map.getOrInsert('a', 1)).toBe(1);
      expect(map.getOrInsertComputed('b', () => 2)).toBe(2);
      expect([...map]).toEqual([['a', 1], ['b', 2]]);
    } finally {
      if (saved.one) proto.getOrInsert = saved.one;
      if (saved.two) proto.getOrInsertComputed = saved.two;
    }
  });

  test('is in the types, of the class and of the shared entry', () => {
    expectTypeOf<ReactiveMap<string, number>['getOrInsert']>().toEqualTypeOf<(key: string, value: number) => number>();
    expectTypeOf<shared.ReactiveMap<string, number>['getOrInsertComputed']>().toEqualTypeOf<(key: string, make: (key: string) => number) => number>();
  });
});

describe('ReactiveValue', () => {
  test('reads a value from outside, listens while it is followed, and stops after', async () => {
    vi.stubGlobal('document', {});
    let n = 1;
    const listeners = new Set<() => void>();
    const value = new ReactiveValue(
      () => n,
      (update) => {
        listeners.add(update);
        return () => listeners.delete(update);
      },
      0,
    );
    expect(listeners.size).toBe(0);
    const { seen, stop } = watching(() => value.current);
    expect(listeners.size).toBe(1);
    n = 2;
    listeners.forEach((update) => update());
    expect(seen).toEqual([1, 2]);
    stop();
    await new Promise((resolve) => setTimeout(resolve));
    expect(listeners.size).toBe(0);
  });

  test('is its fallback on a server, and listens to nothing there', () => {
    vi.stubGlobal('document', undefined);
    const start = vi.fn();
    const value = new ReactiveValue(() => 5, start, 0);
    const { seen, stop } = watching(() => value.current);
    expect(seen).toEqual([0]);
    expect(start).not.toHaveBeenCalled();
    stop();
  });
});
