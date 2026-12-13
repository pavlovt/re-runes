import { describe, expect, test, vi } from 'vitest';
import {
  batch,
  computed,
  effect,
  enqueue,
  getAbortSignal,
  signal,
  untrack,
  WatchedSignal,
} from '../src/graph';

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


describe('M27 graph fixes', () => {
  test('a write by a child effect counts for the outer effect in cycle detection', () => {
    const s = signal(0);
    let runs = 0;
    const stop = () => {
      try {
        effect(() => {
          s.get();
          if (++runs > 1000) throw new Error('runaway');
          return effect(() => void s.set(s.peek() + 1));
        });
      } catch (error) {
        return error as Error;
      }
    };
    const error = stop();
    expect(error?.message).toContain('effect cycle detected');
  });

  test('a queued effect that was disposed does not reach its scheduler', () => {
    const s = signal(0);
    const scheduled = vi.fn((run: () => void) => run());
    let disposeB = () => {};
    effect(() => {
      if (s.get() > 0) disposeB();
    });
    disposeB = effect(() => void s.get(), scheduled);
    scheduled.mockClear();
    s.set(1);
    expect(scheduled).not.toHaveBeenCalled();
  });

  test('an abort listener that reads signals does not subscribe the running observer', () => {
    const flag = signal(0);
    const s2 = signal(0);
    const t = signal(0);
    const derived = computed(() => {
      s2.get();
      getAbortSignal().addEventListener('abort', () => void t.get());
      return s2.peek();
    });
    let runs = 0;
    effect(() => {
      runs++;
      if (flag.get() >= 0) derived.get();
    });
    batch(() => {
      flag.set(1);
      s2.set(1);
    });
    const before = runs;
    t.set(1);
    expect(runs).toBe(before);
  });

  test('a throwing start leaves no subscriptions behind', () => {
    const a = signal(0);
    const bad = new WatchedSignal(() => {
      throw new Error('start');
    });
    const derived = computed(() => {
      a.get();
      bad.get();
    });
    derived.peek();
    const sub = { notify() {} };
    expect(() => bad.subscribe(sub)).toThrow('start');
    expect(bad.subs.size).toBe(0);
    expect(() => derived.subscribe(sub)).toThrow('start');
    expect(derived.subs.size).toBe(0);
    expect(a.subs.size).toBe(0);
    expect(bad.subs.size).toBe(0);
  });

  test('a dependency whose start throws is dropped from the deps of the observer', () => {
    const flag = signal(false);
    const bad = new WatchedSignal(() => {
      throw new Error('start');
    });
    const c = computed(() => (flag.get() ? bad.get() : 0));
    effect(() => void c.get());
    expect(() => flag.set(true)).toThrow('start');
    expect(c.deps.has(bad)).toBe(false);
    expect(bad.subs.size).toBe(0);
  });

  test('a throwing stop still bumps, runs the other stops and the cleanup', () => {
    const stops: string[] = [];
    const w1 = new WatchedSignal(() => () => {
      stops.push('w1');
      throw new Error('stop');
    });
    const w2 = new WatchedSignal(() => () => void stops.push('w2'));
    const cleanup = vi.fn();
    const dispose = effect(() => {
      w1.get();
      w2.get();
      return cleanup;
    });
    expect(() => dispose()).toThrow('stop');
    expect(stops).toEqual(['w1', 'w2']);
    expect(w1.peek()).toBe(1);
    expect(w2.peek()).toBe(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(w1.subs.size).toBe(0);
  });
});

describe('M30 SuspenseException handling in Computed', () => {
  test.each([
    ['DEV SuspenseException', () => new Error('Suspense Exception: This is not a real error!')],
    ['DEV SuspenseyCommitException (#474)', () => new Error('Suspense Exception: should not leak')],
    ['DEV SuspenseActionException (#542)', () => new Error('Suspense Exception: action')],
    ['PROD #460', () => new Error('Minified React error #460; visit https://react.dev/errors/460')],
    ['PROD #474', () => new Error('Minified React error #474; visit https://react.dev/errors/474')],
    ['PROD #542', () => new Error('Minified React error #542; visit https://react.dev/errors/542')],
    ['thrown thenable', () => ({ then() {} })],
  ])('initial throw of %s does not cache failure or bump version', (_, makeError) => {
    let ready = false;
    let runs = 0;
    const c = computed(() => {
      runs++;
      if (!ready) throw makeError();
      return 'resolved';
    });

    const initialVersion = c.version;
    expect(() => c.get()).toThrow();
    expect(c.version).toBe(initialVersion);

    // Even while still suspending, it retries instead of returning cached failure.
    expect(() => c.get()).toThrow();
    expect(runs).toBe(2);
    expect(c.version).toBe(initialVersion);

    ready = true;
    expect(c.get()).toBe('resolved');
    expect(runs).toBe(3);
    expect(c.version).toBe(initialVersion + 1);
  });

  test('recompute-after-initialized when s changes 1 -> 2 and suspends does not cache failure', () => {
    const s = signal(1);
    let ready = false;
    let runs = 0;
    const c = computed(() => {
      runs++;
      const v = s.get();
      if (v === 2 && !ready) {
        throw new Error('Suspense Exception: This is not a real error!');
      }
      return v * 10;
    });

    expect(c.get()).toBe(10);
    const settledVersion = c.version;

    // Subscribe to ensure before-deps and subscriptions survive suspension.
    const notifications = vi.fn();
    c.subscribe({ notify: notifications });
    expect(s.subs.size).toBe(1);

    s.set(2);
    expect(notifications).toHaveBeenCalledTimes(1);
    expect(() => c.get()).toThrow('Suspense Exception:');
    expect(c.version).toBe(settledVersion);
    // Subscriptions to `s` remain intact.
    expect(s.subs.size).toBe(1);

    // Without `s` changing again, resolving `ready` recomputes and returns 20.
    ready = true;
    expect(c.get()).toBe(20);
    expect(c.version).toBe(settledVersion + 1);
    expect(runs).toBe(3);

    // Subsequent writes to `s` still notify `c`.
    s.set(3);
    expect(notifications).toHaveBeenCalledTimes(2);
    expect(c.get()).toBe(30);
  });
});
