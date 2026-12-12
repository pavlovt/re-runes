// Effect behaviour as Svelte 5 has it, after cases in its signal tests
// (sveltejs/svelte, packages/svelte/tests/signals/test.ts, MIT), written for our
// signals. Left out: forks and flushSync scheduling, block effects, effects or
// $effect.root inside a $derived (not supported), and checks of Svelte's own
// internals (reaction lists, versions, ownership counts).
import { expect, test } from 'vitest';
import { computed, signal } from '../../src/core/graph';
import { effect, effectRoot } from '../../src/core/owner';

test('effect with state and derived in it', () => {
  const count = signal(0);
  const double = computed(() => count.get() * 2);
  const log: string[] = [];
  const dispose = effectRoot(() => {
    effect(() => void log.push(`${count.get()}:${double.get()}`));
  });
  count.set(1);
  count.set(2);
  expect(log).toEqual(['0:0', '1:2', '2:4']);
  dispose();
});

test('multiple effects with state and derived in it', () => {
  const count = signal(0);
  const double = computed(() => count.get() * 2);
  const log: string[] = [];
  const dispose = effectRoot(() => {
    effect(() => void log.push(`A:${double.get()}`));
    effect(() => void log.push(`B:${count.get()}:${double.get()}`));
  });
  count.set(1);
  count.set(2);
  expect(log).toEqual(['A:0', 'B:0:0', 'A:2', 'B:1:2', 'A:4', 'B:2:4']);
  dispose();
});

test('effect teardown is removed on re-run', () => {
  const count = signal(0);
  let teardowns = 0;
  const dispose = effectRoot(() => {
    effect(() => {
      if (count.get() === 0) return () => void teardowns++;
    });
  });
  count.set(1);
  count.set(2);
  expect(teardowns).toBe(1);
  dispose();
});

test('an effect that writes what it reads is stopped as a cycle', () => {
  const count = signal(0);
  expect(() =>
    effectRoot(() => {
      effect(() => void count.set(count.get() + 1));
    }),
  ).toThrow('effect cycle detected');
});

test('writing to a signal before reading it from a derived', () => {
  const value = signal(1);
  const double = computed(() => value.get() * 2);
  const log: number[] = [];
  const dispose = effectRoot(() => {
    effect(() => {
      value.set(10);
      log.push(double.get());
    });
  });
  expect(log).toEqual([20]);
  dispose();
});

test('writing to a signal after reading it from a derived', () => {
  const value = signal(1);
  const double = computed(() => value.get() * 2);
  const log: number[] = [];
  const dispose = effectRoot(() => {
    effect(() => {
      log.push(double.get());
      value.set(10);
    });
  });
  expect(log).toEqual([2, 20]);
  dispose();
});

test('two effects with a derived that has no dependencies', () => {
  const empty = computed(() => [] as number[]);
  const log: number[][] = [];
  const dispose = effectRoot(() => {
    effect(() => void log.push(empty.get()));
    effect(() => void log.push(empty.get()));
  });
  expect(log).toEqual([[], []]);
  dispose();
});

test('a derived read only by an effect keeps one subscriber', () => {
  const count = signal(0);
  const same = computed(() => count.get());
  const log: number[] = [];
  const dispose = effectRoot(() => {
    effect(() => void log.push(same.get()));
  });
  count.set(1);
  count.set(2);
  count.set(3);
  expect(log).toEqual([0, 1, 2, 3]);
  expect(count.subs.size).toBe(1);
  dispose();
  expect(count.subs.size).toBe(0);
});
