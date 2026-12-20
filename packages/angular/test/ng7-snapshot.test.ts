// Audit M48 (NG-7): a read through the bridge made a deep copy of the whole value each time.
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ n: 0 }));
vi.mock('@re-runes/core', async (importOriginal) => {
  const original = await importOriginal<typeof import('@re-runes/core')>();
  return { ...original, snapshot: (value: unknown) => (calls.n++, original.snapshot(value)) };
});

import { Persisted, ReactiveMap, ReactiveSet } from '../src/reactivity.ts';

const wait = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

describe('reads through the bridge (NG-7)', () => {
  it('copy a ReactiveMap once to start and once for each change, not for each get', async () => {
    const size = 200;
    const map = new ReactiveMap<number, { v: number }>(Array.from({ length: size }, (_, i) => [i, { v: i }]));
    calls.n = 0;
    for (let i = 0; i < size; i++) map.get(i);
    // One pass over the entries, to find out what the map reads.
    expect(calls.n).toBeLessThanOrEqual(size);
    const started = calls.n;
    for (let i = 0; i < size; i++) map.get(i);
    map.has(3);
    expect(calls.n).toBe(started);
    map.set(0, { v: 100 });
    await wait();
    expect(calls.n).toBe(started + size);
    for (let i = 0; i < size; i++) map.get(i);
    expect(calls.n).toBe(started + size);
  });

  it('copy a ReactiveSet once to start, not for each has', () => {
    const set = new ReactiveSet(Array.from({ length: 100 }, (_, i) => ({ v: i })));
    calls.n = 0;
    const item = { v: 1 };
    for (let i = 0; i < 100; i++) set.has(item);
    expect(calls.n).toBeLessThanOrEqual(100);
  });

  it('copy a Persisted once to start and once for each change, not for each read of current', async () => {
    const value = new Persisted('ng7-persisted', Array.from({ length: 500 }, (_, i) => ({ i })));
    calls.n = 0;
    for (let i = 0; i < 10; i++) void value.current;
    expect(calls.n).toBe(1);
    value.current = [{ i: 1 }];
    await wait();
    expect(calls.n).toBe(2);
    for (let i = 0; i < 10; i++) void value.current;
    expect(calls.n).toBe(2);
  });
});
