// The runtime of generated code, on Angular's signals. A handle has `.value`, so that the
// rewrite is the one of the Vue package.
import { DestroyRef, afterRenderEffect, computed as ngComputed, effect as ngEffect, inject, linkedSignal, signal, untracked, type WritableSignal } from '@angular/core';
import { createWatch, type Watch } from '@angular/core/primitives/signals';
import { checkWrite, created, graphEffect, proxy, proxyVersion, snapshot as coreSnapshot, untrack as coreUntrack } from '@re-runes/core';

const plain = (v: unknown): v is object => {
  if (v === null || typeof v !== 'object') return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null || Array.isArray(v);
};

// ---- deep state: core's proxy, followed by Angular through one version signal per root

function lifetime(): DestroyRef | undefined {
  try {
    return inject(DestroyRef);
  } catch {
    return undefined; // not in an injection context: module level, for ever
  }
}

const views = new WeakMap<object, object>();

/** A core proxy that Angular follows: reading it reads a signal that changes with anything in it. */
function follow<T extends object>(core: T, version: WritableSignal<number>): T {
  const cached = views.get(core);
  if (cached) return cached as T;
  const view = new Proxy(core, {
    get(target, key, receiver) {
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
  });
  views.set(core, view);
  return view;
}

export function deep<T>(value: T): T {
  if (!plain(value)) return value;
  const core = proxy(value) as object;
  const version = signal(0);
  const source = proxyVersion(core)!;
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
  return { get value() { return c(); } };
}
export function writableDerived<T>(fn: () => T): Handle<T> {
  return new Handle(linkedSignal(fn), (v) => v);
}
export const markRaw = <T>(v: T): T => v;

// ---- effects

type Cleanup = void | (() => void);
let controller: AbortController | undefined;

function wrapRun(fn: () => Cleanup, onCleanup: (f: () => void) => void): void {
  const mine = new AbortController();
  onCleanup(() => mine.abort());
  const outer = controller;
  controller = mine;
  try {
    const c = fn();
    if (typeof c === 'function') onCleanup(c);
  } finally {
    controller = outer;
  }
}

/** The roots that are being built: effects made inside them need no injector. */
let root: Watch[] | undefined;

function rootEffect(fn: () => Cleanup): void {
  const cleanups: (() => void)[] = [];
  const watch = createWatch(
    () => {
      cleanups.splice(0).forEach((c) => c());
      wrapRun(fn, (c) => cleanups.push(c));
    },
    (w) => queueMicrotask(() => w.run()),
    true,
  );
  const destroy = watch.destroy.bind(watch);
  watch.destroy = () => {
    cleanups.splice(0).forEach((c) => c());
    destroy();
  };
  root!.push(watch);
  watch.notify();
}

/** `$effect`: after Angular has rendered, in the browser only. */
export function effect(fn: () => Cleanup): void {
  if (root) return rootEffect(fn);
  afterRenderEffect((onCleanup) => wrapRun(fn, onCleanup));
}

/** `$effect.pre`: before the component is checked. */
export function effectPre(fn: () => Cleanup): void {
  if (root) return rootEffect(fn);
  ngEffect((onCleanup) => wrapRun(fn, onCleanup));
}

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
    mine.forEach((w) => w.destroy());
  };
}

export function getAbortSignal(): AbortSignal {
  if (!controller) throw new Error('getAbortSignal() outside an $effect');
  return controller.signal;
}

export const untrack = <T>(fn: () => T): T => untracked(() => coreUntrack(fn));
export const batch = <T>(fn: () => T): T => fn();
export const snapshot = <T>(v: T): T => coreSnapshot(v);
export function inspect(read: () => unknown[], log?: (type: 'init' | 'update', ...v: unknown[]) => void): void {
  let type: 'init' | 'update' = 'init';
  effect(() => {
    const values = read().map((v) => coreSnapshot(v));
    untracked(() => (log ?? ((k, ...r) => console.log(k, ...r)))(type, ...values));
    type = 'update';
  });
}
