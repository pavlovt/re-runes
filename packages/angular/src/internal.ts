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
  META,
  moduleStart as coreModuleStart,
  probe,
  proxy,
  proxyVersion,
  snapshot as coreSnapshot,
  untrack as coreUntrack,
  unwrap,
} from '@re-runes/core';
import { DEV } from './dev';
import { exactly, followWhole, isExact, part } from './exact';

const plain = (v: unknown): v is object => {
  if (v === null || typeof v !== 'object') return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null || Array.isArray(v);
};

let outside = false;

/** Runs `make` as at module level: what it makes belongs to no component, and what it reads is followed by nothing. */
export function forEver<R>(make: () => R): R {
  const before = outside;
  outside = true;
  try {
    return untracked(make);
  } finally {
    outside = before;
  }
}

/** The `DestroyRef` of the injection context that is running, or none at module level, which is for ever. */
export function lifetime(): DestroyRef | undefined {
  if (outside) return undefined;
  try {
    return inject(DestroyRef);
  } catch {
    return undefined;
  }
}

// ---- deep state: core's proxy, followed by Angular through one signal per object

// Each core proxy that Angular has read has one view, and one signal that changes with anything
// in or below it. The signal is told by a subscriber on core's version, which lives as long as the
// object does: no owner stops it, so a view never goes stale, whoever made it or holds it.
const views = new WeakMap<object, object>();

/** The view of a core proxy, of a view (itself), or `value` as it is. */
function view<T>(value: T): T {
  if (typeof value !== 'object' || value === null) return value;
  const known = views.get(value);
  if (known) return known as T;
  if (!plain(value)) return value;
  const core = unwrap(value) as object;
  const source = proxyVersion(core);
  if (!source) return value;
  const version = signal(0);
  source.subscribe({ notify: () => untracked(() => version.update((n) => n + 1)) });
  const handler: Traps = Object.create(traps);
  handler.v = version;
  handler.a = Array.isArray(core);
  const out = new Proxy(core, handler);
  views.set(core, out);
  views.set(out, out);
  return out as T;
}

type Fn = (this: unknown, ...args: unknown[]) => unknown;
const methods = new Map<PropertyKey, Fn>();
// Writers run on core's proxy, so that reading nothing Angular follows: an effect that pushes runs once.
for (const name of ['copyWithin', 'fill', 'pop', 'push', 'reverse', 'shift', 'sort', 'splice', 'unshift'] as const) {
  methods.set(name, function (this: unknown, ...args: unknown[]) {
    const core = unwrap(this) as unknown[];
    const fn = args[0];
    if (name === 'sort' && typeof fn === 'function') args[0] = (a: unknown, b: unknown) => fn(view(a), view(b));
    const out = (core[name] as unknown as Fn).apply(core, args);
    return Array.isArray(out) && !proxyVersion(out) ? out.map(view) : view(out);
  });
}
// Found by identity on core's proxy, which holds no views.
for (const name of ['includes', 'indexOf', 'lastIndexOf'] as const) {
  methods.set(name, function (this: unknown, ...args: unknown[]) {
    const core = unwrap(this) as unknown[];
    (this as unknown[]).length; // followed
    return (core[name] as unknown as Fn).apply(core, args);
  });
}

/** The traps of every view; each view's handler is an object of its own, with this as its prototype. */
interface Traps extends ProxyHandler<object> {
  /** The signal that changes with anything in or below the object. */
  v: WritableSignal<number>;
  /** Whether it is an array. */
  a: boolean;
}

const traps: ProxyHandler<object> = {
  get(this: Traps, target, key, receiver) {
    if (key === META) return Reflect.get(target, key);
    // An index starts with a digit: it is not looked up.
    const method = this.a && typeof key === 'string' && key.charCodeAt(0) > 57 && methods.get(key);
    if (method) return method;
    // A getter runs with the view as `this`, so that what it reads and gives are views.
    const value = followWhole(this.v) ? Reflect.get(target, key, receiver) : coreUntrack(() => Reflect.get(target, key, receiver));
    // A function is given as it is: a method runs on the view, so that what it gives and calls back with are views.
    return typeof value === 'function' ? value : view(value);
  },
  has(this: Traps, target, key) {
    return part(this.v, () => Reflect.has(target, key));
  },
  ownKeys(this: Traps, target) {
    return part(this.v, () => Reflect.ownKeys(target));
  },
  getOwnPropertyDescriptor(this: Traps, target, key) {
    return part(this.v, () => Reflect.getOwnPropertyDescriptor(target, key));
  },
  // Writes go to core's proxy as they are, with it as the receiver. It keeps no views.
  set: (target, key, value) => Reflect.set(target, key, value, target),
  deleteProperty: (target, key) => Reflect.deleteProperty(target, key),
  defineProperty: (target, key, descriptor) => Reflect.defineProperty(target, key, descriptor),
};

/** Plain objects and arrays become deeply reactive; anything else is returned as it is. */
export function deep<T>(value: T): T {
  return plain(value) ? view(proxy(unwrap(value))) as T : value;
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

export function reactive<T>(initial: T): T {
  return deep(initial);
}

export function computed<T>(fn: () => T): { readonly value: T } {
  // What it reads is its own, also where an assigned `$derived` is the first to ask for it.
  const c = ngComputed(() => (isExact() ? coreUntrack(fn) : fn()));
  return {
    get value() {
      return c();
    },
  };
}

/** What a run of an assigned `$derived` gave, as an object of its own for each run. */
type Result<T> = { value: T } | { error: unknown };

/**
 * A `$derived` that is assigned: the assigned value stands until what it is computed from changes.
 * A `linkedSignal` computes again when a signal that it read changes, and an object of state has
 * one signal for all of it, so a change of another field would drop what was assigned. Its source
 * is therefore a result that is another one only after a change of what the last run read: Angular
 * knows that of its own signals, and core of each key of an object, a `Map` and the like.
 */
export function writableDerived<T>(fn: () => T): Handle<T> {
  const start = () => {
    const whole = new Set<() => unknown>();
    let changed = () => false;
    const result = ngComputed((): Result<T> => {
      whole.clear();
      const run = exactly(whole, () =>
        probe((): Result<T> => {
          try {
            return { value: fn() };
          } catch (error) {
            return { error };
          }
        }),
      );
      changed = run.changed;
      return run.value;
    });
    return { result, whole, changed: () => changed() };
  };
  let run: ReturnType<typeof start> | undefined;
  const source = ngComputed(() => {
    run ??= start();
    const last = run.result();
    // Something in one of those objects changed: compute again if it was read.
    for (const version of run.whole) version();
    if (!run.changed()) return last;
    run = start();
    const next = run.result();
    for (const version of run.whole) version();
    return next;
  });
  const computation = (result: Result<T>): T => {
    if ('error' in result) throw result.error;
    return result.value;
  };
  return new Handle(linkedSignal({ source, computation }), (v) => v);
}

// ---- effects

type Cleanup = void | (() => void);

/** The abort controller of the `$effect` that is running. */
let controller: AbortController | undefined;

function run(fn: () => Cleanup, onCleanup: (cleanup: () => void) => void): Cleanup {
  const mine = new AbortController();
  let cleanup: Cleanup;
  // One cleanup, so that the signal aborts before the effect's own cleanup runs, whatever order Angular runs them in.
  onCleanup(() => {
    mine.abort();
    if (typeof cleanup === 'function') cleanup();
  });
  const outer = controller;
  controller = mine;
  try {
    cleanup = fn();
  } finally {
    controller = outer;
  }
  return cleanup;
}

/** The effects of the `$effect.root` that is being built. They need no injector. */
let root: Watch[] | undefined;

function rootEffect(fn: () => Cleanup): void {
  const cleanups: (() => void)[] = [];
  // Untracked: what a cleanup reads must not make the effect run again.
  const clean = () => untracked(() => cleanups.splice(0).forEach((cleanup) => cleanup()));
  let destroyed = false;
  const watch = createWatch(
    () => {
      clean();
      // Its own cleanup stopped the root: it does not run once more.
      if (destroyed) return;
      const late = run(fn, (cleanup) => cleanups.push(cleanup));
      // This run stopped the root, which ran the cleanups before the one of this run was known.
      if (destroyed && typeof late === 'function') untracked(late);
    },
    (w) => queueMicrotask(() => w.run()),
    true,
  );
  const destroy = watch.destroy.bind(watch);
  watch.destroy = () => {
    destroyed = true;
    try {
      clean();
    } finally {
      destroy();
    }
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
  // As core stops one: the effects, then the root's own cleanup, each once. Whatever one of them
  // throws, the rest still run, and the first error is thrown.
  const stop = () => {
    const steps: (() => void)[] = mine.splice(0).map((watch) => () => watch.destroy());
    const last = cleanup;
    cleanup = undefined;
    if (typeof last === 'function') steps.push(() => untracked(last));
    let failure: { error: unknown } | undefined;
    for (const step of steps) {
      try {
        step();
      } catch (error) {
        failure ??= { error };
      }
    }
    if (failure) throw failure.error;
  };
  try {
    cleanup = fn();
  } catch (error) {
    // No stop function reaches the caller, so what `fn` made would run for ever.
    stop();
    throw error;
  } finally {
    root = outer;
  }
  return stop;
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
export function inspect<T extends unknown[]>(read: () => [...T], log?: NoInfer<(type: 'init' | 'update', ...values: T) => void>): void {
  if (!DEV || typeof document === 'undefined') return;
  let type: 'init' | 'update' = 'init';
  const watch = () =>
    effect(() => {
      // Followed all the way down: a change deep in an object logs too.
      const values = read().map((v) => coreSnapshot(v)) as T;
      const show = log ?? ((kind, ...rest) => console.log(kind, ...rest));
      untracked(() => show(type, ...values));
      type = 'update';
    });
  // At module level of a rune file there is no injection context, which `afterRenderEffect` needs:
  // there it is an effect of a root that is never stopped, as the state it logs is never dropped.
  if (root || lifetime()) watch();
  else effectRoot(watch);
}
export { moduleEnd, moduleResume, moduleWait } from '@re-runes/core';

declare const process: { env: Record<string, string | undefined> };

/** Set by `provideRunesServer()`, on `globalThis` so that both copies of the package (ESM and CommonJS) read one flag. */
const GUARDED = Symbol.for('re-runes.angular.server');
let asked = false;

/** A unit test without a DOM looks like a server, and has no requests to keep apart. */
function underTest(): boolean {
  try {
    return !!(process.env.VITEST || process.env.JEST_WORKER_ID) || process.env.NODE_ENV === 'test';
  } catch {
    return false;
  }
}

/**
 * The start of the body of a compiled rune file: core's `moduleStart`. On a server, in development,
 * the first one also asks, a task later, whether the request guard is on, and warns if it is not:
 * without `provideRunesServer()` a write to module state while a request renders is not refused.
 * A task later, because the server config is a module too, which may load after the rune file.
 */
export function moduleStart<T>(value?: T): T {
  if (DEV && !asked && typeof document === 'undefined') {
    asked = true;
    if (!underTest()) {
      setTimeout(() => {
        if ((globalThis as Record<symbol, unknown>)[GUARDED]) return;
        console.warn(
          're-runes: this server renders with no request guard: a write to the state of a rune file during a request is not ' +
            'refused, so one user could see what another did. Add provideRunesServer() from @re-runes/angular/server to the ' +
            'server config (`ng add @re-runes/angular` does it).',
        );
      });
    }
  }
  return coreModuleStart(value);
}
