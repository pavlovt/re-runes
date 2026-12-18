// The runtime of generated code, on Angular's signals. A handle has `.value`, so that the
// rewrite is the one of the Vue package (both come from `@re-runes/transform`). Not for
// hand-written imports.

import {
  DestroyRef,
  afterRenderEffect,
  computed as ngComputed,
  effect as ngEffect,
  inject,
  linkedSignal,
  signal,
  untracked,
  type WritableSignal,
} from '@angular/core';
import { createWatch, getActiveConsumer, type Watch } from '@angular/core/primitives/signals';
import {
  checkWrite,
  created,
  graphEffect,
  proxy,
  proxyVersion,
  snapshot as coreSnapshot,
  untrack as coreUntrack,
} from '@re-runes/core';

// Replaced by the bundler, as in Angular.
declare const process: { env: { NODE_ENV?: string } };
const DEV = typeof process === 'undefined' || process.env.NODE_ENV !== 'production';

const plain = (v: unknown): v is object => {
  if (v === null || typeof v !== 'object') return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null || Array.isArray(v);
};

/** The `DestroyRef` of the injection context that is running, or none at module level, which is for ever. */
export function lifetime(): DestroyRef | undefined {
  try {
    return inject(DestroyRef);
  } catch {
    return undefined;
  }
}

// ---- deep state: core's proxy, followed by Angular through one signal per root

const views = new WeakMap<object, object>();

/** A core proxy that Angular follows: a read goes through a signal that changes with anything in the root. */
function follow<T extends object>(core: T, version: WritableSignal<number>): T {
  const cached = views.get(core);
  if (cached) return cached as T;
  const view = new Proxy(core, {
    get(target, key) {
      version();
      const value = Reflect.get(target, key, target);
      if (typeof value === 'function') return value.bind(target);
      return plain(value) && proxyVersion(value) ? follow(value, version) : value;
    },
    has(target, key) {
      version();
      return Reflect.has(target, key);
    },
    ownKeys(target) {
      version();
      return Reflect.ownKeys(target);
    },
    getOwnPropertyDescriptor(target, key) {
      version();
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    // Writes go to core's proxy as they are, with it as the receiver.
    set: (target, key, value) => Reflect.set(target, key, value, target),
    deleteProperty: (target, key) => Reflect.deleteProperty(target, key),
    defineProperty: (target, key, descriptor) => Reflect.defineProperty(target, key, descriptor),
  });
  views.set(core, view);
  return view;
}

/** Plain objects and arrays become deeply reactive; anything else is returned as it is. */
export function deep<T>(value: T): T {
  if (!plain(value)) return value;
  const core = proxy(value) as object;
  const source = proxyVersion(core);
  if (!source) return value;
  const version = signal(0);
  let first = true;
  const stop = graphEffect(() => {
    source.get();
    if (first) first = false;
    else untracked(() => version.update((n) => n + 1));
  });
  lifetime()?.onDestroy(stop);
  return follow(core, version) as T;
}

// ---- handles

class Handle<T> {
  constructor(
    private readonly s: WritableSignal<T>,
    private readonly wrap: (v: T) => T,
  ) {
    created(this);
  }
  get value(): T {
    return this.s();
  }
  set value(v: T) {
    checkWrite(this);
    this.s.set(this.wrap(v));
  }
}

export function ref<T>(initial: T): Handle<T> {
  return new Handle(signal(deep(initial)), deep);
}

export function shallowRef<T>(initial: T): Handle<T> {
  return new Handle(signal(initial), (v) => v);
}

export function reactive<T extends object>(initial: T): T {
  return deep(initial);
}

export function computed<T>(fn: () => T): { readonly value: T } {
  const c = ngComputed(fn);
  return {
    get value() {
      return c();
    },
  };
}

/** A `$derived` that is assigned: the assigned value stands until what it is computed from changes. */
export function writableDerived<T>(fn: () => T): Handle<T> {
  return new Handle(linkedSignal(fn), (v) => v);
}

// ---- effects

type Cleanup = void | (() => void);

/** The abort controller of the `$effect` that is running. */
let controller: AbortController | undefined;

function run(fn: () => Cleanup, onCleanup: (cleanup: () => void) => void): void {
  const mine = new AbortController();
  // The signal aborts before the effect's own cleanup runs.
  onCleanup(() => mine.abort());
  const outer = controller;
  controller = mine;
  try {
    const cleanup = fn();
    if (typeof cleanup === 'function') onCleanup(cleanup);
  } finally {
    controller = outer;
  }
}

/** The effects of the `$effect.root` that is being built. They need no injector. */
let root: Watch[] | undefined;

function rootEffect(fn: () => Cleanup): void {
  const cleanups: (() => void)[] = [];
  const watch = createWatch(
    () => {
      cleanups.splice(0).forEach((cleanup) => cleanup());
      run(fn, (cleanup) => cleanups.push(cleanup));
    },
    (w) => queueMicrotask(() => w.run()),
    true,
  );
  const destroy = watch.destroy.bind(watch);
  watch.destroy = () => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    destroy();
  };
  root!.push(watch);
  watch.notify();
}

/**
 * `$effect.tracking`: true while a `computed`, an effect or a template is read, and false in
 * a constructor, an event handler and inside `untrack`.
 */
export function tracking(): boolean {
  return getActiveConsumer() !== null;
}

/** `$effect`: after Angular has rendered, in the browser only. */
export function effect(fn: () => Cleanup): void {
  if (root) return rootEffect(fn);
  afterRenderEffect((onCleanup) => run(fn, onCleanup));
}

/** `$effect.pre`: before the component is checked. */
export function effectPre(fn: () => Cleanup): void {
  if (root) return rootEffect(fn);
  ngEffect((onCleanup) => run(fn, onCleanup));
}

/** `$effect.root`: effects that no component owns. Returns what stops them. */
export function effectRoot(fn: () => Cleanup): () => void {
  const outer = root;
  const mine: Watch[] = (root = []);
  let cleanup: Cleanup;
  try {
    cleanup = fn();
  } finally {
    root = outer;
  }
  return () => {
    if (typeof cleanup === 'function') cleanup();
    mine.forEach((watch) => watch.destroy());
  };
}

/**
 * An `AbortSignal` that aborts when the `$effect` that is running runs again or stops.
 * Call it before the first `await`.
 */
export function getAbortSignal(): AbortSignal {
  if (!controller) {
    throw new Error('re-runes: getAbortSignal() can only be called while a $effect is running, before its first await.');
  }
  return controller.signal;
}

/** Reads without being followed, by Angular or by core's graph. */
export function untrack<T>(fn: () => T): T {
  return untracked(() => coreUntrack(fn));
}

/** Angular batches changes by itself, so this only runs `fn`: it is there for code that is shared with React. */
export function batch<T>(fn: () => T): T {
  return fn();
}

/** A plain, serializable copy. */
export function snapshot<T>(value: T): T {
  return coreSnapshot(value);
}

/**
 * `$inspect(a, b)`: logs the values now and whenever they change. Only in development.
 * With `log` (from `.with(fn)`) it calls that instead of `console.log`.
 */
export function inspect(read: () => unknown[], log?: (type: 'init' | 'update', ...values: unknown[]) => void): void {
  if (!DEV || typeof document === 'undefined') return;
  let type: 'init' | 'update' = 'init';
  effect(() => {
    // Followed all the way down: a change deep in an object logs too.
    const values = read().map((v) => coreSnapshot(v));
    const show = log ?? ((kind, ...rest) => console.log(kind, ...rest));
    untracked(() => show(type, ...values));
    type = 'update';
  });
}
