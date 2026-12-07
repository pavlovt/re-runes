// The hooks that transformed components call. Each one tells the component's
// store what the render depends on. Hooks run on every render, so nothing is
// lost when React Compiler or useMemo skips a read.

import {
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { Computed, Signal, Source, computed, enqueue, type Subscriber } from '../core/graph';
import {
  frozenSnapshot,
  frozenView,
  proxyVersion,
  raw,
  setRenderCheck,
  snapshotMode,
  state,
  withSnapshots,
} from '../core/proxy';

export interface RuneScope {
  /** What this render depends on, with the versions it saw. */
  readonly seen: Map<Source<unknown>, number>;
}

export interface StateRune<T> {
  get(): T;
  set(value: T): T;
}

export interface DerivedRune<T> {
  get(): T;
}

// Whether a rune component is rendering. It starts in useRuneScope and ends at
// the first of: the commit, a throw (see withRunes), or the next microtask.
let rendering = false;
let microtaskQueued = false;

function beginRender(): void {
  rendering = true;
  if (microtaskQueued) return;
  microtaskQueued = true;
  queueMicrotask(() => {
    microtaskQueued = false;
    rendering = false;
  });
}

function endRender(): void {
  rendering = false;
}

setRenderCheck(() => rendering);

/**
 * Wraps a component or custom hook that uses runes, so that rendering ends when
 * it throws or suspends. A wrapper because React Compiler does not compile
 * functions that contain try.
 */
export function withRunes<A extends unknown[], R>(inner: (...args: A) => R): (...args: A) => R {
  const outer = (...args: A): R => {
    try {
      return inner(...args);
    } catch (error) {
      endRender();
      throw error;
    }
  };
  Object.defineProperty(outer, 'name', { value: inner.name.replace(/\$$/, '') });
  return outer;
}

/** Brings the versions in `seen` up to date and says whether any had changed. */
function outdated(seen: Map<Source<unknown>, number>): boolean {
  let changed = false;
  for (const [source, version] of seen) {
    source.refresh();
    if (source.version !== version) {
      seen.set(source, source.version);
      changed = true;
    }
  }
  return changed;
}

/** One per component (and per custom hook): what useSyncExternalStore reads. */
class ScopeStore implements Subscriber {
  queued = false;
  /** The render in progress. */
  pending: Map<Source<unknown>, number> | null = null;
  private committed = new Map<Source<unknown>, number>();
  private listener: (() => void) | null = null;
  private version = 0;

  // React hears about a write once the whole batch is done.
  notify(): void {
    if (this.listener) enqueue(this);
  }

  flush(): void {
    this.queued = false;
    this.listener?.();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listener = listener;
    for (const source of this.committed.keys()) source.subscribe(this);
    // Defensive: React before 19.3 can unsubscribe and subscribe again without
    // reading in between (mobxjs/mobx#4608), losing a write that nobody heard.
    if (outdated(this.committed)) {
      this.version++;
      listener();
    }
    return () => {
      for (const source of this.committed.keys()) source.unsubscribe(this);
      this.listener = null;
    };
  };

  getSnapshot = (): number => {
    const committed = outdated(this.committed);
    // Also the render in progress, so that React notices tearing.
    const pending = this.pending !== null && outdated(this.pending);
    if (committed || pending) this.version++;
    return this.version;
  };

  commit(seen: Map<Source<unknown>, number>): void {
    if (this.listener) {
      for (const source of this.committed.keys()) {
        if (!seen.has(source)) source.unsubscribe(this);
      }
      for (const source of seen.keys()) source.subscribe(this);
    }
    this.committed = seen;
    this.pending = null;
    // A write between render and commit.
    if (outdated(seen)) {
      this.version++;
      this.listener?.();
    }
  }
}

export function useRuneScope(): RuneScope {
  beginRender();
  const [store] = useState(() => new ScopeStore());
  useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const scope: RuneScope = { seen: new Map() };
  store.pending = scope.seen;
  useInsertionEffect(endRender);
  useLayoutEffect(() => store.commit(scope.seen));
  return scope;
}

function register(scope: RuneScope, source: Source<unknown>): number {
  source.refresh();
  scope.seen.set(source, source.version);
  return source.version;
}

class Handle<T> implements StateRune<T> {
  constructor(
    private readonly source: Signal<T> | null,
    private readonly constant?: T,
  ) {}

  get(): T {
    const value = this.source ? this.source.get() : (this.constant as T);
    return snapshotMode() ? frozenSnapshot(value) : value;
  }

  set(next: T): T {
    if (!this.source) {
      throw new Error('re-runes: only $state variables can be assigned');
    }
    this.source.set(next);
    return next;
  }
}

interface Derived<T> {
  /** Frozen results, for render. */
  render: Computed<T>;
  /** Live results, for event handlers and effects. */
  live: Computed<T>;
}

class DerivedHandle<T> implements DerivedRune<T> {
  constructor(private readonly derived: Derived<T>) {}

  get(): T {
    return snapshotMode() ? this.derived.render.get() : this.derived.live.get();
  }
}

// React Compiler caches `handle.get()` on the identity of `handle`, so a handle
// is replaced exactly when what it returns changes.
const handles = new WeakMap<object, { a: number; b: number; handle: unknown }>();

function handleFor<H>(key: object, a: number, b: number, create: () => H): H {
  const known = handles.get(key);
  if (known && known.a === a && known.b === b) return known.handle as H;
  const handle = create();
  handles.set(key, { a, b, handle });
  return handle;
}

function useSignal<T>(scope: RuneScope, source: Signal<T>): StateRune<T> {
  const version = register(scope, source);
  // A value that is reactive state can also change inside.
  const deep = proxyVersion(source.peek());
  const below = deep ? register(scope, deep) : -1;
  return handleFor(source, version, below, () => new Handle(source));
}

/** What render reads, and subscribes to, for a derived value. */
function renderView<T>(read: () => T): Computed<T> {
  return computed(() => withSnapshots(() => frozenView(read())));
}

function useDerived<T>(scope: RuneScope, derived: Derived<T>): DerivedRune<T> {
  const version = register(scope, derived.render);
  return handleFor(derived.render, version, -1, () => new DerivedHandle(derived));
}

const moduleDerived = new WeakMap<Computed<unknown>, Derived<unknown>>();

export function useStateRune<T>(scope: RuneScope, initial: T): StateRune<T> {
  const [source] = useState(() => state(initial));
  return useSignal(scope, source);
}

export function useRawRune<T>(scope: RuneScope, initial: T): StateRune<T> {
  const [source] = useState(() => raw(initial));
  return useSignal(scope, source);
}

export function useDerivedRune<T>(scope: RuneScope, fn: () => T): DerivedRune<T> {
  const derived = useMemo<Derived<T>>(() => ({ render: renderView(fn), live: computed(fn) }), [fn]);
  return useDerived(scope, derived);
}

/**
 * For state declared outside the component. React Compiler treats module-level
 * bindings as constants, so it has to reach the component through a hook.
 */
export function useModuleRune<T>(scope: RuneScope, value: Signal<T>): StateRune<T>;
export function useModuleRune<T>(scope: RuneScope, value: Source<T>): DerivedRune<T>;
export function useModuleRune<T>(scope: RuneScope, value: T): DerivedRune<T>;
export function useModuleRune(scope: RuneScope, value: unknown): DerivedRune<unknown> {
  if (value instanceof Signal) return useSignal(scope, value);
  if (value instanceof Computed) {
    let derived = moduleDerived.get(value);
    if (!derived) {
      derived = { render: renderView(() => value.get()), live: value };
      moduleDerived.set(value, derived);
    }
    return useDerived(scope, derived);
  }
  const deep = proxyVersion(value);
  const below = deep ? register(scope, deep) : -1;
  const create = () => new Handle<unknown>(null, value);
  if ((typeof value !== 'object' || value === null) && typeof value !== 'function') return create();
  return handleFor(value as object, 0, below, create);
}
