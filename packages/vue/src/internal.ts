// The runtime that generated code uses. Not for hand-written imports.

import { pauseTracking, resetTracking } from '@vue/reactivity';
import { computed, effectScope, getCurrentScope, getCurrentWatcher, isRef, shallowRef, toRaw, watch, watchEffect, type ComputedRef, type WritableComputedRef } from 'vue';

// Replaced by the bundler, as in Vue.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

/** The abort controller of the `$effect` that is running. */
let current: AbortController | undefined;

type Cleanup = void | (() => void);

function effectWith(fn: () => Cleanup, flush: 'pre' | 'post') {
  // Svelte throws `effect_orphan`. Vue's `watchEffect` has no scope to join, so it runs for ever.
  if (DEV && !getCurrentScope()) {
    console.warn(
      're-runes: a $effect was made where no component or scope owns it (in an event handler, after an await, ' +
        'or at module level), so it never stops. Make it while a component sets up, or at module level inside $effect.root.',
    );
  }
  return watchEffect(
    (onCleanup) => {
      const controller = new AbortController();
      // The signal aborts before the effect's own cleanup runs.
      onCleanup(() => controller.abort());
      const outer = current;
      current = controller;
      let cleanup: Cleanup;
      try {
        cleanup = fn();
      } finally {
        current = outer;
      }
      if (typeof cleanup === 'function') onCleanup(cleanup);
    },
    { flush },
  );
}

/**
 * `$effect.tracking`: true while an effect, a `computed`, a `watch` source or a render reads it,
 * false elsewhere and inside `untrack`. Vue does not export what is tracking, so a read of a
 * `shallowRef` shows it: Vue 3.5 keeps the link that a tracked read made on the `dep` of the ref.
 */
export function tracking(): boolean {
  const probe = shallowRef(0) as unknown as { value: number; dep?: { activeLink?: unknown } };
  void probe.value;
  return probe.dep?.activeLink !== undefined;
}

/** `$effect`: after the DOM has changed. */
export function effect(fn: () => Cleanup): void {
  effectWith(fn, 'post');
}

/** `$effect.pre`: before the DOM changes. */
export function effectPre(fn: () => Cleanup): void {
  effectWith(fn, 'pre');
}

/** `$effect.root`: effects that no component owns. Returns what stops them. */
export function effectRoot(fn: () => Cleanup): () => void {
  const scope = effectScope(true);
  let cleanup: Cleanup;
  scope.run(() => {
    cleanup = fn();
  });
  return () => {
    if (typeof cleanup === 'function') cleanup();
    scope.stop();
  };
}

/**
 * An `AbortSignal` that aborts when the `$effect` that is running runs again or stops.
 * Call it before the first `await`.
 */
export function getAbortSignal(): AbortSignal {
  if (!current) {
    throw new Error('re-runes: getAbortSignal() can only be called while a $effect is running, before its first await.');
  }
  return current.signal;
}

/** Reads without being followed. */
export function untrack<T>(fn: () => T): T {
  pauseTracking();
  try {
    return fn();
  } finally {
    resetTracking();
  }
}

/** Vue batches changes by itself, so this only runs `fn`: it is there for code that is shared with React. */
export function batch<T>(fn: () => T): T {
  return fn();
}

const UNSET = Symbol('unset');

/** A `$derived` that is assigned: the assigned value stands until what it is computed from changes. */
export function writableDerived<T>(fn: () => T): WritableComputedRef<T> {
  const derived = computed(fn);
  const assigned = shallowRef<T | typeof UNSET>(UNSET);
  // What the computation reads has changed: it wins again.
  watch(derived, () => (assigned.value = UNSET), { flush: 'sync' });
  return computed({
    get: () => (assigned.value === UNSET ? derived.value : assigned.value),
    set: (value: T) => {
      assigned.value = value;
    },
  });
}

/**
 * A plain, serializable copy: refs unwrapped, proxies removed. It reads through the proxies, so a
 * render or a `computed` that takes one follows the state, as in Svelte. A class instance gives
 * what its `toJSON` returns, and without one its own fields (a field that is `$state`
 * is an accessor of the class, so it is not one of them).
 */
export function snapshot<T>(value: T): T {
  return copy(value, true, new Map()) as T;
}

function copy(value: unknown, follow: boolean, seen: Map<object, unknown>): unknown {
  const raw = follow ? value : toRaw(value);
  if (raw === null || typeof raw !== 'object') return raw;
  const object = raw as object & { toJSON?: () => unknown };
  if (seen.has(object)) return seen.get(object);
  if (isRef(object)) return copy(object.value, follow, seen);
  if (object instanceof Date) return new Date(object.getTime());
  if (typeof object.toJSON === 'function' && !Array.isArray(object)) return object.toJSON();
  if (object instanceof Map) {
    const out = new Map();
    seen.set(object, out);
    for (const [k, v] of object) out.set(copy(k, follow, seen), copy(v, follow, seen));
    return out;
  }
  if (object instanceof Set) {
    const out = new Set();
    seen.set(object, out);
    for (const v of object) out.add(copy(v, follow, seen));
    return out;
  }
  const out: Record<string, unknown> | unknown[] = Array.isArray(object) ? [] : {};
  seen.set(object, out);
  for (const key of Object.keys(object)) (out as Record<string, unknown>)[key] = copy((object as Record<string, unknown>)[key], follow, seen);
  return out;
}

type Trigger = { target: object; key?: unknown; newValue?: unknown; oldValue?: unknown };
interface Traced {
  onTrigger?: (event: Trigger) => void;
}

/** For each traced effect: what changed since its last run. */
const triggered = new WeakMap<object, Trigger[]>();

/**
 * `$inspect.trace(label)`, the first statement of an effect's function: logs why it runs. Vue tells
 * a watcher what triggered it (`onTrigger`, development builds only), so the first run puts a
 * listener on the watcher that is running, and each later run logs what it heard since the last.
 */
export function trace(label: string): void {
  if (!DEV || typeof document === 'undefined') return;
  const watcher = getCurrentWatcher() as (object & Traced) | undefined;
  if (!watcher) return;
  const heard = triggered.get(watcher);
  if (!heard) {
    triggered.set(watcher, []);
    watcher.onTrigger = (event) => void triggered.get(watcher)?.push(event);
    console.log(`${label}: first run`);
    return;
  }
  // A write to an array reports its index and its length: one change, named by the array.
  const events = heard.splice(0).filter((event, i, all) => !Array.isArray(event.target) || all.findIndex((other) => other.target === event.target) === i);
  untrack(() => {
    const what = events.length === 1 ? 'this' : `these ${events.length}`;
    console.groupCollapsed(`${label}: ran again, because ${what} changed`);
    try {
      for (const { target, key, newValue } of events) {
        // A ref is what `$state` made; a key of an object is a field of state.
        if (isRef(target)) console.log('$state', snapshot(newValue));
        else if (Array.isArray(target)) console.log('array', snapshot(target));
        else console.log(String(key), snapshot(newValue));
      }
    } finally {
      console.groupEnd();
    }
  });
}

/**
 * `$inspect(a, b)`: logs the values now and whenever they change. Only in development.
 * With `log` (from `.with(fn)`) it calls that instead of `console.log`.
 */
export function inspect(read: () => unknown[], log?: (type: 'init' | 'update', ...values: unknown[]) => void): void {
  if (!DEV || typeof document === 'undefined') return;
  let type: 'init' | 'update' = 'init';
  watchEffect(
    () => {
      // Followed all the way down: a change deep in an object logs too.
      const values = read().map((v) => copy(v, true, new Map()));
      const show = log ?? ((kind, ...rest) => console.log(kind, ...rest));
      untrack(() => show(type, ...values));
      type = 'update';
    },
    { flush: 'post' },
  );
}

export type { ComputedRef };
