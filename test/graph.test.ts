import { describe, expect, test, vi } from 'vitest';
import { batch, computed, effect, enqueue, signal, untrack } from '../src/core/graph';

describe('computed', () => {
  test('a diamond computes once per change', () => {
    const a = signal(1);
    const b = computed(() => a.get() + 1);
    const c = computed(() => a.get() * 10);
    const fn = vi.fn(() => b.get() + c.get());
    const d = computed(fn);
    const seen: number[] = [];
    effect(() => void seen.push(d.get()));

    a.set(2);

    expect(seen).toEqual([12, 23]);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  test('is lazy and cached, and unused ones do not recompute', () => {
    const a = signal(1);
    const fn = vi.fn(() => a.get() * 2);
    const c = computed(fn);
    expect(fn).not.toHaveBeenCalled();

    expect(c.get()).toBe(2);
    expect(c.get()).toBe(2);
    a.set(2);
    a.set(3);
    expect(fn).toHaveBeenCalledTimes(1);

    expect(c.get()).toBe(6);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  test('does not recompute when an unrelated signal changes', () => {
    const a = signal(1);
    const other = signal(1);
    const fn = vi.fn(() => a.get());
    const c = computed(fn);
    c.get();
    other.set(2);
    c.get();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  test('tracks only the dependencies of the last run', () => {
    const flag = signal(true);
    const a = signal('a');
    const b = signal('b');
    const run = vi.fn();
    const c = computed(() => (flag.get() ? a.get() : b.get()));
    effect(() => {
      c.get();
      run();
    });

    b.set('b2');
    expect(run).toHaveBeenCalledTimes(1);
    flag.set(false);
    a.set('a2');
    expect(run).toHaveBeenCalledTimes(2);
    expect(a.subs.size).toBe(0);
  });

  test('an equal result does not re-run dependents', () => {
    const a = signal(1);
    const positive = computed(() => a.get() > 0);
    const run = vi.fn();
    effect(() => {
      positive.get();
      run();
    });
    a.set(2);
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('releases its dependencies when nobody listens', () => {
    const a = signal(1);
    const c = computed(() => a.get() * 2);
    c.get();
    expect(a.subs.size).toBe(0);
    const dispose = effect(() => void c.get());
    expect(a.subs.size).toBe(1);
    dispose();
    expect(a.subs.size).toBe(0);
    a.set(5);
    expect(c.get()).toBe(10);
  });

  test('rethrows its error and recovers', () => {
    const a = signal(0);
    const c = computed(() => {
      if (a.get() === 0) throw new Error('zero');
      return a.get();
    });
    expect(() => c.get()).toThrow('zero');
    expect(() => c.get()).toThrow('zero');
    a.set(1);
    expect(c.get()).toBe(1);
  });

  test('reports a cycle', () => {
    const c: { get(): number } = computed((): number => c.get() + 1);
    expect(() => c.get()).toThrow('depends on itself');
  });
});

describe('effect', () => {
  test('runs cleanup before the next run and on dispose', () => {
    const a = signal(1);
    const log: string[] = [];
    const dispose = effect(() => {
      const value = a.get();
      log.push(`run ${value}`);
      return () => log.push(`cleanup ${value}`);
    });
    a.set(2);
    dispose();
    dispose();
    a.set(3);
    expect(log).toEqual(['run 1', 'cleanup 1', 'run 2', 'cleanup 2']);
  });

  test('can dispose itself while running', () => {
    const a = signal(0);
    const cleanup = vi.fn();
    let dispose = () => {};
    const run = vi.fn();
    dispose = effect(() => {
      run();
      if (a.get() === 1) dispose();
      return cleanup;
    });
    a.set(1);
    a.set(2);
    expect(run).toHaveBeenCalledTimes(2);
    expect(cleanup).toHaveBeenCalledTimes(2);
    expect(a.subs.size).toBe(0);
  });

  test('re-runs after writing something it read', () => {
    const a = signal(0);
    effect(() => {
      if (a.get() < 3) a.set(a.get() + 1);
    });
    expect(a.get()).toBe(3);
  });

  test('a throwing effect does not stop the others', () => {
    const a = signal(0);
    const other = vi.fn();
    effect(() => {
      if (a.get() === 1) throw new Error('boom');
    });
    effect(() => {
      a.get();
      other();
    });
    expect(() => a.set(1)).toThrow('boom');
    expect(other).toHaveBeenCalledTimes(2);
  });

  test('a scheduler decides when re-runs happen', () => {
    const a = signal(1);
    const pending: (() => void)[] = [];
    const seen: number[] = [];
    effect(
      () => void seen.push(a.get()),
      (run) => pending.push(run),
    );
    a.set(2);
    a.set(3);
    expect(seen).toEqual([1]);
    for (const run of pending) run();
    expect(seen).toEqual([1, 3]);
  });
});

describe('batch and untrack', () => {
  test('batch gives one notification', () => {
    const a = signal(1);
    const b = signal(1);
    const seen: number[] = [];
    effect(() => void seen.push(a.get() + b.get()));
    batch(() => {
      a.set(2);
      batch(() => b.set(2));
      expect(seen).toEqual([2]);
    });
    expect(seen).toEqual([2, 4]);
  });

  test('setting an equal value notifies nobody', () => {
    const a = signal(NaN);
    const run = vi.fn();
    effect(() => {
      a.get();
      run();
    });
    a.set(NaN);
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('untrack reads without subscribing', () => {
    const a = signal(1);
    const run = vi.fn();
    effect(() => {
      untrack(() => a.get());
      run();
    });
    a.set(2);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

test('an enqueued job runs once, after the outermost batch', () => {
  const a = signal(1);
  const b = signal(1);
  const seen: number[] = [];
  const job = {
    queued: false,
    flush() {
      this.queued = false;
      seen.push(a.peek() + b.peek());
    },
    dispose() {},
    notify() {
      enqueue(this);
    },
  };
  a.subscribe(job);
  b.subscribe(job);
  batch(() => {
    a.set(2);
    b.set(2);
    expect(seen).toEqual([]);
  });
  expect(seen).toEqual([4]);
});

test('a cycle cuts the effect that writes, not the ones that only read', () => {
  const q = signal(0);
  const seen: number[] = [];
  effect(() => void seen.push(q.get()));
  expect(() => effect(() => void q.set(q.get() + 1))).toThrow('effect cycle detected');
  expect(seen.at(-1)).toBe(q.peek());
  q.set(500);
  expect(seen.at(-1)).toBe(500);
});

test('the cycle limit is for effects: other jobs keep running', () => {
  // A long but finite chain of effects, each of which changes what a job watches.
  const steps = Array.from({ length: 301 }, () => signal(false));
  const total = signal(0);
  let runs = 0;
  let stopped = false;
  const job = {
    queued: false,
    flush() {
      this.queued = false;
      runs++;
    },
    dispose() {
      stopped = true;
    },
    notify() {
      if (!stopped) enqueue(this);
    },
  };
  total.subscribe(job);
  for (let i = 0; i < 300; i++) {
    effect(() => {
      if (!steps[i]!.get()) return;
      steps[i + 1]!.set(true);
      total.set(untrack(() => total.get()) + 1);
    });
  }
  steps[0]!.set(true);
  expect(total.peek()).toBe(300);
  expect(runs).toBeGreaterThan(100);
  expect(stopped).toBe(false);
});
