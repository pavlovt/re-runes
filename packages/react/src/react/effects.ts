// `$effect` and `$effect.pre` in components. The signal graph decides when an
// effect is out of date and React decides when it runs: after a commit, so that
// the effect sees the screen as it now is.

import { useEffect, useInsertionEffect, useLayoutEffect, useReducer, useState } from 'react';
import {
  type Cleanup,
  type Computed,
  type EffectFn,
  type Scheduler,
  inspection,
  type Inspector,
  computed,
  deferred,
  effect,
  emptyLike,
  isPlain,
  isProxy,
  stateOf,
  unwrap,
} from '@re-runes/core';
import { outsideRender } from './render';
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

/** What an object with getters or methods that a component got in render stands for. */
const standsFor = new WeakMap<object, object>();

export function markStandIn<T extends object>(standIn: T, live: object): T {
  // One may be made of another.
  standsFor.set(standIn, standsFor.get(live) ?? live);
  return standIn;
}

/**
 * What an effect depends on, for a value that it uses. Render sees a class
 * instance, and what a factory made, through an object that is replaced after
 * every change inside. An effect reads the live state through it and follows what
 * it reads, so it starts again only for another instance. A frozen snapshot of a
 * plain object stays what it is: nothing read of it is followed.
 */
function liveState(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  try {
    return standsFor.get(value) ?? unwrap(value);
  } catch {
    // The window of a frame from another origin refuses to be asked.
    return value;
  }
}

/** The plain copy that a component got of an array that a factory made, with what it was made of. */
const copyOf = new WeakMap<object, object>();

export function markCopy(copy: object, live: object): void {
  copyOf.set(copy, live);
}

/**
 * The state that a value from render stands for, if it stands for any. What is read through a view
 * is followed; a snapshot and a copy are plain data, and count only with `copies`.
 */
function stateBehind(value: unknown, copies: boolean): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  try {
    const live = standsFor.get(value) ?? (isProxy(value) ? unwrap(value) : undefined);
    if (live || !copies) return live;
    const state = copyOf.get(value) ?? stateOf(value);
    return state === value ? undefined : state;
  } catch {
    return undefined;
  }
}

/**
 * `value` with the state itself in place of what render sees of it, also inside plain objects that
 * the component got or built. `found` hears of a snapshot or a copy.
 */
function withState(value: unknown, found: () => void, done = new Map<object, unknown>()): unknown {
  const state = stateBehind(value, true);
  if (state) {
    if (!stateBehind(value, false)) found();
    return state;
  }
  // A React element leads to the whole tree.
  if (!isPlain(value) || '$$typeof' in value) return value;
  if (done.has(value)) return done.get(value);
  const out = emptyLike(value);
  done.set(value, out);
  for (const key of Object.keys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    if ('value' in descriptor) descriptor.value = withState(descriptor.value, found, done);
    Object.defineProperty(out, key, descriptor);
  }
  return out;
}

/**
 * What the expression of an assigned `$derived` uses, as the transform gives it: for `a.b.c`, the
 * values of `a`, `a.b` and `a.b.c`.
 */
export type Path = unknown[];

const last = (path: Path): unknown => path[path.length - 1];

/** The deps of an assigned `$derived`: each value, and which state it was read from. */
export function usePaths(paths: Path[]): unknown[] {
  const values = useInputs(paths.map(last));
  return [...values, ...paths.flatMap((path) => path.slice(0, -1).map((value) => stateBehind(value, true)))];
}

/**
 * Whether two renders gave an expression the same state to read from, and the same values beside
 * it. What it read inside that state is not looked at: the graph follows it. With `copies` false a
 * snapshot is a value like any other.
 */
export function sameSources(before: Path[], after: Path[], copies: boolean): boolean {
  const stands = (value: unknown) => stateBehind(value, copies) ?? value;
  return after.every((path, i) => {
    const old = before[i]!;
    for (const [j, step] of path.entries()) {
      const [a, b] = [old[j], step].map((each) => (each instanceof Fresh ? each.value : each));
      const state = stateBehind(b, true);
      if (stateBehind(a, true) !== state) return false;
      if (stateBehind(b, copies)) return true;
      if (j < path.length - 1) continue;
      return step instanceof Fresh ? sameContents(a, b, stands) : Object.is(a, b);
    }
    return true;
  });
}

/**
 * What `fn` reads of the state behind the snapshots among `args`, which are plain data in what it
 * computes: a computed that has a new version after a change of any of it. Null if there are none,
 * and false if it cannot be told, as `fn` fails with the state itself.
 */
export function readsBehind(fn: (...args: any[]) => unknown, args: unknown[]): Computed<object> | false | null {
  let copies = false;
  const live = args.map((arg) => withState(arg, () => (copies = true)));
  if (!copies) return null;
  let failed = false;
  const reads = computed(() => {
    try {
      fn(...live);
    } catch {
      failed = true;
    }
    return {};
  });
  reads.refresh();
  return failed ? false : reads;
}

const same = (value: unknown): unknown => value;

/**
 * Whether two values hold the same. Plain data, dates, regular expressions, maps
 * and sets are compared inside, and anything else, such as a function or a class
 * instance, by the identity of what `stands` gives for it.
 */
function sameContents(
  a: unknown,
  b: unknown,
  stands: (value: unknown) => unknown,
  seen = new Map<object, Set<object>>(),
): boolean {
  if (Object.is(stands(a), stands(b))) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const kind = Object.getPrototypeOf(a);
  if (kind !== Object.getPrototypeOf(b)) return false;
  if (kind === Date.prototype) return Object.is((a as Date).getTime(), (b as Date).getTime());
  if (kind === RegExp.prototype) {
    return (a as RegExp).source === (b as RegExp).source && (a as RegExp).flags === (b as RegExp).flags;
  }
  const isCollection = kind === Map.prototype || kind === Set.prototype;
  if (!isCollection && !isPlain(a)) return false;
  let peers = seen.get(a);
  if (peers?.has(b)) return true;
  if (!peers) seen.set(a, (peers = new Set()));
  peers.add(b);
  if (isCollection) {
    return sameContents([...(a as Set<unknown>)], [...(b as Set<unknown>)], stands, seen);
  }
  const keys = Reflect.ownKeys(a);
  return (
    keys.length === Reflect.ownKeys(b).length &&
    keys.every((key) => {
      const left = Object.getOwnPropertyDescriptor(a, key)!;
      const right = Object.getOwnPropertyDescriptor(b, key);
      // A getter is not called, so an object with one counts as changed.
      return !!right && 'value' in left && 'value' in right && sameContents(left.value, right.value, stands, seen);
    })
  );
}

/**
 * The deps to give React: each fresh input stays what it was while what is in it
 * does not change. Staged during render and committed in `useInsertionEffect` so
 * a thrown-away concurrent render never clobbers committed inputs. The first
 * `live` of them are compared by the state that they stand for.
 */
export function useInputs(inputs: unknown[], live = 0): unknown[] {
  const [kept] = useState(() => new Map<number, unknown>());
  const pending = new Map<number, unknown>();
  const next = inputs.map((input, i) => {
    const stands = i < live ? liveState : same;
    if (!(input instanceof Fresh)) return stands(input);
    const value = kept.has(i) && sameContents(kept.get(i), input.value, stands) ? kept.get(i) : input.value;
    pending.set(i, value);
    return value;
  });
  useInsertionEffect(() => {
    kept.clear();
    for (const [i, value] of pending) kept.set(i, value);
  });
  return next;
}

/**
 * Starts effects after the commit, and again when `inputs` change. What they
 * read brings re-runs through the commit queue. `derivedInputs` are those that
 * they use through a `$derived`: compared as the `$derived` compares them, so that
 * an effect starts again when it is replaced by a new one.
 */
export function useStarted(
  useAfter: typeof useEffect,
  start: (scheduler: Scheduler) => Cleanup,
  inputs: unknown[],
  derivedInputs: unknown[] = [],
): void {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [queue] = useState(() => new CommitQueue(rerender));
  const deps = useInputs([...inputs, ...derivedInputs], inputs.length);
  useAfter(() => outsideRender(() => queue.flush()));
  // `inputs` says when to restart with `start`.
  useAfter(() => {
    const stop = outsideRender(() => start(queue.schedule));
    return () => outsideRender(stop);
  }, deps);
}

/**
 * Each run takes the function of the latest commit, not the one the effect
 * started with: after Fast Refresh, it is the edited code that runs next.
 */
function useLatestStarted(
  useAfter: typeof useEffect,
  fn: EffectFn,
  inputs: unknown[],
  derivedInputs?: unknown[],
): void {
  const [latest] = useState(() => {
    const kept = { fn, start: undefined as unknown as (scheduler: Scheduler) => Cleanup };
    kept.start = deferred(() => effect(() => kept.fn())).start;
    return kept;
  });
  useAfter(() => {
    latest.fn = fn;
  });
  useStarted(useAfter, latest.start, inputs, derivedInputs);
}

/** `$effect`. `inputs` are the values `fn` uses that are not state, `derivedInputs` those through a `$derived`. */
export function useEffectRune(fn: EffectFn, inputs: unknown[], derivedInputs?: unknown[]): void {
  useLatestStarted(useEffect, fn, inputs, derivedInputs);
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
      useEffectRune(inspection(read, inspector, kept), [], inputs);
    }
  : () => {};

/** `$effect.pre`: before the browser paints. */
export function usePreEffectRune(fn: EffectFn, inputs: unknown[], derivedInputs?: unknown[]): void {
  useLatestStarted(useLayoutEffect, fn, inputs, derivedInputs);
}
