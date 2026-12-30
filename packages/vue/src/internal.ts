// The runtime that generated code uses. Not for hand-written imports.

import { computed as plainComputed, pauseTracking, resetTracking } from '@vue/reactivity';
import { computed, effectScope, getCurrentScope, getCurrentWatcher, isRef, shallowRef, toRaw, watchEffect, type WritableComputedRef } from 'vue';

// Replaced by the bundler, as in Vue.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

/** The abort controller of the `$effect` that is running. */
let current: AbortController | undefined;

type Cleanup = void | (() => void);

/** While a root stops: what the cleanups of its effects threw. The first is thrown when all have run. */
let stopping: { error: unknown }[] | undefined;

function effectWith(fn: () => Cleanup, flush: 'pre' | 'post') {
  // Svelte throws `effect_orphan`. Vue's `watchEffect` has no scope to join, so it runs for ever.
  if (DEV && !getCurrentScope()) {
    console.warn(
      're-runes: a $effect was made where no component or scope owns it (in an event handler, after an await, ' +
        'or at module level), so it never stops. Make it while a component sets up, or at module level inside $effect.root.',
    );
  }
  const scope = getCurrentScope();
  return watchEffect(
    (onCleanup) => {
      // Its own cleanup stopped the root that owns it: Vue still runs it this once.
      if (scope && !scope.active) return;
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
      if (typeof cleanup !== 'function') return;
      const clean = cleanup;
      // In development Vue throws what a cleanup throws, out of `scope.stop()`, and the effects after it would keep running.
      let ran = false;
      const guarded = () => {
        // Once: a cleanup that stops its own root is called again by Vue, from inside itself.
        if (ran) return;
        ran = true;
        if (!stopping) return clean();
        try {
          clean();
        } catch (error) {
          stopping.push({ error });
        }
      };
      // This run stopped the root: Vue has run the cleanups, and would never run this one.
      if (scope && !scope.active) guarded();
      else onCleanup(guarded);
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
  try {
    scope.run(() => {
      cleanup = fn();
    });
  } catch (error) {
    // No stop function reaches the caller, so what `fn` made would run for ever.
    scope.stop();
    throw error;
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    // The effects first, then the root's own cleanup, as core does it: whatever one of them throws,
    // the rest still run, and the first error is thrown.
    const outer = stopping;
    const failures: { error: unknown }[] = (stopping = []);
    try {
      scope.stop();
    } catch (error) {
      failures.push({ error });
    } finally {
      stopping = outer;
    }
    if (typeof cleanup === 'function') {
      // Untracked: a computed or an effect that calls stop() must not follow what the cleanup reads.
      pauseTracking();
      try {
        cleanup();
      } catch (error) {
        failures.push({ error });
      } finally {
        resetTracking();
      }
    }
    if (failures.length > 0) throw failures[0]!.error;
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

/**
 * A `$derived` that is assigned: the assigned value stands until what it is computed from changes.
 * It is lazy and makes no watcher. Each run of the computation gives a new box, and an assigned
 * value is kept with the box that stood when it was assigned, so it counts only while that box is
 * still the current one. The box holds the error when the computation throws, so that a write
 * never throws it and a read does. The computed is the plain one of `@vue/reactivity`: Vue's own
 * does not cache while a component is set up on the server, and each read would give a new box.
 */
export function writableDerived<T>(fn: () => T): WritableComputedRef<T> {
  const boxed = plainComputed((): { value: T } | { error: unknown } => {
    try {
      return { value: fn() };
    } catch (error) {
      return { error };
    }
  });
  const assigned = shallowRef<{ box: object; value: T }>();
  return computed({
    get: () => {
      // Read first, so that a reader follows a write also while the computation throws.
      const kept = assigned.value;
      const box = boxed.value;
      if (kept && kept.box === box) return kept.value;
      if ('error' in box) throw box.error;
      return box.value;
    },
    set: (value: T) => {
      // A write inside an effect must not make the effect follow the computation.
      pauseTracking();
      try {
        assigned.value = { box: boxed.value, value };
      } finally {
        resetTracking();
      }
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
  let raw = follow ? value : toRaw(value);
  // A ref gives what it holds. A ref that holds itself gives nothing.
  for (const refs = new Set<unknown>(); isRef(raw); raw = follow ? raw.value : toRaw(raw.value)) {
    if (refs.has(raw)) return undefined;
    refs.add(raw);
  }
  if (raw === null || typeof raw !== 'object') return raw;
  const object = raw as object & { toJSON?: () => unknown };
  if (seen.has(object)) return seen.get(object);
  if (object instanceof Date) return new Date(object.getTime());
  if (object instanceof RegExp) {
    const out = new RegExp(object.source, object.flags);
    out.lastIndex = object.lastIndex;
    return out;
  }
  if (object instanceof DataView) return new DataView(object.buffer.slice(object.byteOffset, object.byteOffset + object.byteLength));
  if (ArrayBuffer.isView(object)) return (object as Uint8Array).slice();
  if (object instanceof ArrayBuffer) return object.slice(0);
  if (typeof object.toJSON === 'function' && !Array.isArray(object)) {
    const json = object.toJSON();
    // What it gives can hold live state: copy that too.
    if (json !== object) return copy(json, follow, seen);
  }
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
  for (const key of Object.keys(object)) {
    const item = copy((object as Record<string, unknown>)[key], follow, seen);
    // A plain assignment of `__proto__` would replace the prototype of the copy.
    if (key === '__proto__') Object.defineProperty(out, key, { value: item, writable: true, enumerable: true, configurable: true });
    else (out as Record<string, unknown>)[key] = item;
  }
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

