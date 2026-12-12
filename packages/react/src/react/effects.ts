// `$effect` and `$effect.pre` in components. The signal graph decides when an
// effect is out of date and React decides when it runs: after a commit, so that
// the effect sees the screen as it now is.

import { useEffect, useLayoutEffect, useReducer, useState } from 'react';
import type { Cleanup, EffectFn, Scheduler } from '../core/graph';
import { inspection, type Inspector } from '../core/inspect';
import { deferred, effect } from '../core/owner';
import { isPlain } from '../core/proxy';

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

// How many effects may set each other off before we call it a loop. React gives
// up at 50 nested updates with an error that says less.
const LIMIT = 25;

// How many effects, one writing and the next hearing of it, led to the run that
// is going on. -1 when other code is running.
let depth = -1;

/** The runs that wait for a component's next commit. */
class CommitQueue {
  private pending = new Set<() => void>();
  private depth = 0;

  constructor(private readonly rerender: () => void) {}

  schedule: Scheduler = (run) => {
    this.depth = Math.max(this.pending.size > 0 ? this.depth : 0, depth + 1);
    this.pending.add(run);
    this.rerender();
  };

  flush(): void {
    if (this.pending.size === 0) return;
    const runs = [...this.pending];
    this.pending.clear();
    if (this.depth > LIMIT) {
      throw new Error(
        're-runes: an $effect keeps re-running because it changes state that it also reads. ' +
          'Compute the value with $derived, or read it inside untrack(() => …).',
      );
    }
    const previous = depth;
    depth = this.depth;
    try {
      for (const run of runs) run();
    } finally {
      depth = previous;
    }
  }
}

/** An input that is made while rendering, so that it can be a new object every time. */
class Fresh {
  constructor(readonly value: unknown) {}
}

export function fresh(value: unknown): unknown {
  return new Fresh(value);
}

/**
 * Whether two values hold the same. Plain data, dates, maps and sets are compared
 * inside, and anything else, such as a function or a class instance, by identity.
 */
function sameContents(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true;
  // The depth stops at data that contains itself.
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || depth > 20) return false;
  const kind = Object.getPrototypeOf(a);
  if (kind !== Object.getPrototypeOf(b)) return false;
  if (kind === Date.prototype) return Object.is((a as Date).getTime(), (b as Date).getTime());
  if (kind === Map.prototype || kind === Set.prototype) {
    return sameContents([...(a as Set<unknown>)], [...(b as Set<unknown>)], depth + 1);
  }
  if (!isPlain(a)) return false;
  const keys = Reflect.ownKeys(a);
  return (
    keys.length === Reflect.ownKeys(b).length &&
    keys.every((key) => {
      const left = Object.getOwnPropertyDescriptor(a, key)!;
      const right = Object.getOwnPropertyDescriptor(b, key);
      // A getter is not called, so an object with one counts as changed.
      return (
        !!right && 'value' in left && 'value' in right && sameContents(left.value, right.value, depth + 1)
      );
    })
  );
}

/**
 * The deps to give React: each fresh input stays what it was while what is in it
 * does not change.
 */
export function useInputs(inputs: unknown[]): unknown[] {
  const [kept] = useState(() => new Map<number, unknown>());
  return inputs.map((input, i) => {
    if (!(input instanceof Fresh)) return input;
    if (!kept.has(i) || !sameContents(kept.get(i), input.value)) kept.set(i, input.value);
    return kept.get(i);
  });
}

/**
 * Starts effects after the commit, and again when `inputs` change. What they
 * read brings re-runs through the commit queue.
 */
export function useStarted(
  useAfter: typeof useEffect,
  start: (scheduler: Scheduler) => Cleanup,
  inputs: unknown[],
): void {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [queue] = useState(() => new CommitQueue(rerender));
  const deps = useInputs(inputs);
  useAfter(() => queue.flush());
  // `start` is new on every render; `inputs` says when to take the new one.
  useAfter(() => start(queue.schedule), deps);
}

/**
 * Each run takes the function of the latest commit, not the one the effect
 * started with: after Fast Refresh, it is the edited code that runs next.
 */
function useLatestStarted(useAfter: typeof useEffect, fn: EffectFn, inputs: unknown[]): void {
  const [latest] = useState(() => ({ fn }));
  useAfter(() => {
    latest.fn = fn;
  });
  useStarted(useAfter, deferred(() => effect(() => latest.fn())).start, inputs);
}

/** `$effect`. `inputs` are the values `fn` uses that are not state. */
export function useEffectRune(fn: EffectFn, inputs: unknown[]): void {
  useLatestStarted(useEffect, fn, inputs);
}

/** `$inspect` in a component: an effect that logs. Nothing in production. */
export const useInspectRune: (
  read: () => unknown[],
  inputs: unknown[],
  inspector?: Inspector,
) => void = DEV
  ? function useInspectRune(read, inputs, inspector) {
      const [kept] = useState(() => ({ logged: false }));
      // StrictMode mounts twice, and each time starts over.
      useEffect(
        () => () => {
          kept.logged = false;
        },
        [kept],
      );
      useEffectRune(inspection(read, inspector, kept), inputs);
    }
  : () => {};

/** `$effect.pre`: before the browser paints. */
export function usePreEffectRune(fn: EffectFn, inputs: unknown[]): void {
  useLatestStarted(useLayoutEffect, fn, inputs);
}
