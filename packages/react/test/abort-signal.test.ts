// getAbortSignal: a signal that aborts when the derived or effect that asked runs
// again, or the effect is disposed.
import { expect, expectTypeOf, test } from 'vitest';
import { computed, graphEffect as effect, getAbortSignal, signal } from '@re-runes/core';
import { getAbortSignal as fromEntry } from '../src/index';

test('an effect: aborted when it runs again, before its cleanup', () => {
  const n = signal(0);
  const log: string[] = [];
  const stop = effect(() => {
    const abort = getAbortSignal();
    const value = n.get();
    abort.addEventListener('abort', () => log.push(`abort ${value}`));
    return () => log.push(`cleanup ${value}`);
  });
  expect(log).toEqual([]);
  n.set(1);
  expect(log).toEqual(['abort 0', 'cleanup 0']);
  n.set(2);
  expect(log).toEqual(['abort 0', 'cleanup 0', 'abort 1', 'cleanup 1']);
  stop();
  expect(log.slice(4)).toEqual(['abort 2', 'cleanup 2']);
});

test('an effect: the same signal for the whole run, a new one for the next', () => {
  const n = signal(0);
  const signals: AbortSignal[] = [];
  effect(() => {
    n.get();
    signals.push(getAbortSignal(), getAbortSignal());
  });
  n.set(1);
  expect(signals[0]).toBe(signals[1]);
  expect(signals[0]!.aborted).toBe(true);
  expect(signals[2]).toBe(signals[3]);
  expect(signals[2]!.aborted).toBe(false);
});

test('an effect that did not run again is not aborted', () => {
  const n = signal(0);
  let seen!: AbortSignal;
  effect(() => {
    seen = getAbortSignal();
    n.get();
  });
  n.set(0);
  expect(seen.aborted).toBe(false);
});

test('a derived: aborted when it is computed again', () => {
  const n = signal(1);
  const signals: AbortSignal[] = [];
  const doubled = computed(() => {
    signals.push(getAbortSignal());
    return n.get() * 2;
  });
  expect(doubled.get()).toBe(2);
  // Cached: not run again, not aborted.
  expect(doubled.get()).toBe(2);
  expect(signals).toHaveLength(1);
  expect(signals[0]!.aborted).toBe(false);
  n.set(2);
  expect(doubled.get()).toBe(4);
  expect(signals[0]!.aborted).toBe(true);
  expect(signals[1]!.aborted).toBe(false);
});

test('a fetch is cancelled by the next run', async () => {
  const n = signal(0);
  const results: string[] = [];
  effect(() => {
    const abort = getAbortSignal();
    const value = n.get();
    new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => resolve(`done ${value}`), 5);
      abort.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(abort.reason);
      });
    }).then(
      (text) => results.push(text),
      () => results.push(`cancelled ${value}`),
    );
  });
  n.set(1);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(results).toEqual(['cancelled 0', 'done 1']);
});

test.each([
  ['outside anything', () => getAbortSignal()],
  ['in a cleanup', () => effect(() => () => void getAbortSignal())()],
])('throws %s, naming where it can be called', (_, call) => {
  expect(call).toThrow(/getAbortSignal\(\) can only be called while a \$derived.*\$effect/);
});

test('after an await it throws', async () => {
  let caught: unknown;
  effect(() => {
    void Promise.resolve().then(() => {
      try {
        getAbortSignal();
      } catch (error) {
        caught = error;
      }
    });
  });
  await Promise.resolve();
  await Promise.resolve();
  expect(String(caught)).toMatch(/after an await/);
});

test('types', () => {
  expectTypeOf(getAbortSignal).toEqualTypeOf<() => AbortSignal>();
  expect(fromEntry).toBe(getAbortSignal);
});
