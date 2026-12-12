// batch is public: many writes under $effect.root run an effect once.
import { describe, expect, test } from 'vitest';
import { batch } from '../src/index';
import { signal } from '../src/core/graph';
import { effect, effectRoot } from '../src/core/owner';

describe('batch', () => {
  test('runs an effect once for several writes, and returns the result', () => {
    const a = signal(0);
    const b = signal(0);
    const runs: number[] = [];
    effectRoot(() => {
      effect(() => {
        runs.push(a.get() + b.get());
      });
    });
    expect(runs).toEqual([0]);

    const result = batch(() => {
      a.set(1);
      b.set(2);
      return 'done';
    });
    expect(result).toBe('done');
    expect(runs).toEqual([0, 3]);
  });

  test('without it, each write runs the effect', () => {
    const a = signal(0);
    const runs: number[] = [];
    effectRoot(() => {
      effect(() => {
        runs.push(a.get());
      });
    });
    a.set(1);
    a.set(2);
    expect(runs).toEqual([0, 1, 2]);
  });
});
