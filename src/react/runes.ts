// The hooks that transformed components call. Each one tells the component's
// store what the render depends on. Hooks run on every render, so nothing is
// lost when React Compiler or useMemo skips a read.

import {
  createContext,
  createElement,
  type ReactNode,
  useContext,
  useEffect,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { Computed, Signal, Source, computed, enqueue, type Subscriber } from '../core/graph';
import { inComponent } from '../core/guard';
import {
  frozenSnapshot,
  Lazy,
  frozenView,
  isInstance,
  isProxy,
  proxyVersion,
  raw,
  setRenderCheck,
  snapshotMode,
  state,
  unview,
  withSnapshots,
} from '../core/proxy';
import { deferred } from '../core/owner';
import { useInputs, useStarted } from './effects';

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

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

/**
 * Wraps a component or custom hook that uses runes, so that rendering ends when
 * it throws or suspends. A wrapper because React Compiler does not compile
 * functions that contain try.
 */
export function withRunes<A extends unknown[], R>(inner: (...args: A) => R): (...args: A) => R {
  const outer = (...args: A): R => {
    try {
      return inComponent(() => inner(...args));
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
      throw new Error(
        're-runes: only $state variables can be assigned. Assign the state this value comes from, ' +
          'or one of its properties.',
      );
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

class DerivedHandle<T> implements StateRune<T> {
  constructor(private readonly derived: Derived<T>) {}

  get(): T {
    return snapshotMode() ? this.derived.render.get() : this.derived.live.get();
  }

  // For a derived whose `render` follows `live`: the transform writes no other.
  set(next: T): T {
    this.derived.live.set(unview(next) as T);
    return next;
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

function useDerived<T>(scope: RuneScope, derived: Derived<T>): StateRune<T> {
  const version = register(scope, derived.render);
  return handleFor(derived.render, version, -1, () => new DerivedHandle(derived));
}

const moduleDerived = new WeakMap<Computed<unknown>, Derived<unknown>>();

/** The value to start from, computing one that was made lazy. */
function start<T>(initial: T): T {
  return initial instanceof Lazy ? (outsideRender(initial.create) as T) : initial;
}

export function useStateRune<T>(scope: RuneScope, initial: T): StateRune<T> {
  const [source] = useState(() => state(start(initial)));
  return useSignal(scope, source);
}

export function useRawRune<T>(scope: RuneScope, initial: T): StateRune<T> {
  const [source] = useState(() => raw(start(initial)));
  return useSignal(scope, source);
}

export function useDerivedRune<T>(scope: RuneScope, fn: () => T): DerivedRune<T> {
  const derived = useMemo<Derived<T>>(() => ({ render: renderView(fn), live: computed(fn) }), [fn]);
  return useDerived(scope, derived);
}

/**
 * A `$derived` that is assigned. `inputs` are the values `fn` uses that are not
 * state: while they stay the same it is one computed, which keeps what it was
 * given until the state it reads changes.
 */
export function useWritableDerivedRune<T>(
  scope: RuneScope,
  fn: () => T,
  inputs: unknown[],
): StateRune<T> {
  const deps = useInputs(inputs);
  const derived = useMemo<Derived<T>>(() => {
    const live = computed(fn);
    return { render: renderView(() => live.get()), live };
  }, deps);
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
  if (!isProxy(value) && readsState(value)) {
    const standIn = useStandIn(scope, value);
    if (standIn) return standIn;
  }
  const deep = proxyVersion(value);
  const below = deep ? register(scope, deep) : -1;
  const create = () => new Handle<unknown>(null, value);
  if ((typeof value !== 'object' || value === null) && typeof value !== 'function') {
    // One handle per value, so that React Compiler's cache can hit.
    let handle = primitives.get(value);
    if (!handle) {
      // A binding that keeps taking new values must not fill memory.
      if (primitives.size >= 1000) primitives.clear();
      primitives.set(value, (handle = create()));
    }
    return handle;
  }
  return handleFor(value as object, 0, below, create);
}

const primitives = new Map<unknown, Handle<unknown>>();

type Fields = Record<PropertyKey, unknown>;

/** A plain object, other than a React element or type, with getters or state in it. */
function readsState(value: unknown): value is Fields {
  if (typeof value !== 'object' || value === null || '$$typeof' in value) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return Object.values(Object.getOwnPropertyDescriptors(value)).some(
    (descriptor) => descriptor.get !== undefined || isProxy(descriptor.value),
  );
}

const views = new WeakMap<object, Computed<Fields>>();

/** The same properties as `live`: frozen values in render, live ones outside. */
function standIn(live: Fields, view: Computed<Fields>): Fields {
  const out: Fields = {};
  for (const key of Object.keys(live)) {
    Object.defineProperty(out, key, {
      enumerable: true,
      get: () => (snapshotMode() ? view.get()[key] : live[key]),
      set: (next) => {
        live[key] = next;
      },
    });
  }
  return out;
}

/**
 * React Compiler would cache a getter's first result for good, so the component
 * gets a stand-in that is replaced whenever what the getters read changes.
 * Returns null if nothing in `live` reads state.
 */
function useStandIn(scope: RuneScope, live: Fields): DerivedRune<Fields> | null {
  let view = views.get(live);
  if (!view) views.set(live, (view = renderView(() => ({ ...live }))));
  view.refresh();
  if (view.deps.size === 0) return null;
  const known = view;
  const version = register(scope, known);
  return handleFor(known, version, -1, () => new Handle<Fields>(null, standIn(live, known)));
}

/** Runs `fn` as ordinary code although a component is rendering. */
function outsideRender<T>(fn: () => T): T {
  const was = rendering;
  rendering = false;
  try {
    return fn();
  } finally {
    rendering = was;
  }
}

/** What a factory creates, once, with its effects, which run while mounted. */
function useMade<T>(create: () => T) {
  const [made] = useState(() => deferred(() => outsideRender(create)));
  useStarted(useEffect, made.start, [made]);
  return made;
}

/** One instance per component of what a factory creates, and of its effects. */
export function useFactory<T>(create: () => T): T {
  const scope = useRuneScope();
  return useShown(scope, useMade(create).value);
}

/** What a component gets of a store, so that it hears of changes to it. */
function useShown<T>(scope: RuneScope, live: T): T {
  // State itself only needs a new identity when it changes; reading and writing
  // go through to it.
  const deep = proxyVersion(live);
  if (deep) {
    const version = register(scope, deep);
    // A class instance has its own view, replaced when its fields change.
    if (isInstance(live)) return frozenSnapshot(live);
    return handleFor(deep, version, -1, () => new Proxy(live as object, {})) as T;
  }
  if (readsState(live)) {
    const handle = useStandIn(scope, live);
    if (handle) return handle.get() as T;
  }
  return live;
}

export type StoreProviderProps<P> = { children?: ReactNode } & (undefined extends P
  ? { initial?: P }
  : { initial: P });

/**
 * A store for each provider, so on the server one for each request. `create` runs
 * once, with the provider's `initial`; every user of the hook sees that store.
 */
export function createContextStore<P, T>(
  create: (initial: P) => T,
): [Provider: (props: StoreProviderProps<P>) => ReactNode, useStore: () => T] {
  const Context = createContext<{ value: T } | null>(null);

  function Provider({ initial, children }: StoreProviderProps<P>): ReactNode {
    // In a render, so that on the server this state is not taken to be shared.
    const made = useMade(() => inComponent(() => create(initial as P)));
    return createElement(Context.Provider, { value: made }, children);
  }

  function useStore(): T {
    const scope = useRuneScope();
    const made = useContext(Context);
    if (!made) {
      throw new Error(
        're-runes: this component uses a context store, so render its Provider above it, for ' +
          'example in a layout.',
      );
    }
    return useShown(scope, made.value);
  }

  return [Provider, useStore];
}

/** Generated at the top of a function that creates state outside a component. */
export function assertNotRendering(name: string): void {
  if (!DEV || !rendering) return;
  throw new Error(
    `re-runes: ${name}() creates state and was called while a component was rendering, which would ` +
      `create new state on every render. Use useFactory(${name}) in the component, or call it at module level.`,
  );
}
