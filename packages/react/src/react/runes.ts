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
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  Computed,
  Signal,
  Source,
  abort,
  computed,
  currentObserver,
  enqueue,
  type Subscriber,
  inComponent,
  setWriteRenderCheck,
  type DerivedRune,
  type StateRune,
  setHydrating,
  type ReadKey,
  checkHeld,
  frozenSnapshot,
  Lazy,
  frozenView,
  isInstance,
  isFollowed,
  isHeldPlainly,
  isProxy,
  keySources,
  proxyVersion,
  raw,
  readName,
  setReadHook,
  setRenderCheck,
  snapshotMode,
  state,
  stateOf,
  withSnapshots,
  deferred,
} from '@re-runes/core';
import { useInputs, useStarted } from './effects';

export interface RuneScope {
  /** What this render depends on, with the versions it saw. */
  readonly seen: Map<Source<unknown>, number>;
  /** The component's store, kept between renders. Not on the server. */
  readonly store?: ScopeStore;
}

export type { DerivedRune, StateRune };

// Whether a rune component is rendering. It starts in useRuneScope and ends at
// the first of: the commit, a throw (see withRunes), or the next microtask.
let rendering = false;
let microtaskQueued = false;

function beginRender(): void {
  if (DEV && !session) session = { seen: [], reads: new Map(), checked: false };
  rendering = true;
  // Until useSyncExternalStore asks for the server snapshot.
  setHydrating(false);
  if (microtaskQueued) return;
  microtaskQueued = true;
  queueMicrotask(() => {
    microtaskQueued = false;
    rendering = false;
    session = null;
    setHydrating(false);
  });
}

function endRender(): void {
  rendering = false;
  session = null;
  setHydrating(false);
}

setRenderCheck(() => rendering);
setWriteRenderCheck(() => rendering);

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

/**
 * In development: what the components that rendered together read of shared
 * state, and what they follow, so that a read nobody follows can be named. One
 * for the renders from the first rune scope until the commit; a custom hook
 * with runes is a scope of its own, so the reads are matched against all of them.
 */
interface Session {
  seen: Map<Source<unknown>, number>[];
  reads: Map<object, Set<ReadKey>>;
  checked: boolean;
}
let session: Session | null = null;
const warnedReads = new WeakMap<object, Set<ReadKey>>();

if (DEV) {
  setReadHook((owner, key) => {
    if (!session) return;
    let keys = session.reads.get(owner);
    if (!keys) session.reads.set(owner, (keys = new Set()));
    keys.add(key);
  });
}

function warnUnfollowed({ seen, reads }: Session): void {
  for (const [owner, keys] of reads) {
    for (const key of keys) {
      // checkHeld named the cause already.
      if (isFollowed(owner, key, seen) || isHeldPlainly(owner)) continue;
      let warned = warnedReads.get(owner);
      if (!warned) warnedReads.set(owner, (warned = new Set()));
      if (warned.has(key)) continue;
      warned.add(key);
      console.warn(
        `re-runes: a component read \`${readName(owner, key)}\` of shared state while rendering, ` +
          'but it does not follow that state, so it will not update when it changes. The plugin only ' +
          'sees state that a component imports from a *.rune file or creates itself, so this happens ' +
          'in a component it did not rewrite (one from a package, or a file with no runes), and for ' +
          'an instance that came in through props, useState or useRef. Read the state in a component ' +
          'with runes that imports it, or create the instance with useFactory. See docs/limits.md.',
      );
    }
  }
}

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

/**
 * What the calls of one function read while a component rendered. React
 * Compiler caches a call on the identity of what is called, so `wrapped` is
 * replaced when any of it changes.
 */
interface Calls {
  read: Map<Source<unknown>, number>;
  /** The function as it records what it reads. */
  wrapped: object | null;
  handle: Handle<unknown> | null;
}

/** What a component got for an object with methods. */
interface Shown {
  handle: Handle<unknown>;
  /** What it was made from: the getters' version, then each method as given. */
  made: unknown[];
}

/** One per component (and per custom hook): what useSyncExternalStore reads. */
class ScopeStore implements Subscriber {
  queued = false;
  /** Keyed by the function called. */
  readonly calls = new Map<object, Calls>();
  /** Keyed by the object whose methods are called. */
  readonly shown = new Map<object, Shown>();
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

  // React asks for this on the server and while hydrating, and nowhere else.
  getServerSnapshot = (): number => {
    setHydrating(true);
    return this.getSnapshot();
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
  useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const scope: RuneScope = { seen: new Map(), store };
  const own = session;
  own?.seen.push(scope.seen);
  store.pending = scope.seen;
  useInsertionEffect(endRender);
  useLayoutEffect(() => {
    store.commit(scope.seen);
    if (own && !own.checked) {
      own.checked = true;
      warnUnfollowed(own);
    }
  });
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
    this.derived.live.set(stateOf(next) as T);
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

/**
 * A `$derived` in a component. `inputs` are the values `fn` uses that are not
 * state: while they stay the same it is one computed, also without React
 * Compiler. Without them, `fn` changing makes a new one.
 */
export function useDerivedRune<T>(scope: RuneScope, fn: () => T, inputs?: unknown[]): DerivedRune<T> {
  const deps = useInputs(inputs ?? [fn]);
  const derived = useMemo<Derived<T>>(() => {
    const live = computed(fn);
    return { render: renderView(() => live.get()), live };
  }, deps);
  useAbortReplaced(derived);
  return useDerived(scope, derived);
}

/**
 * When a derived is replaced by one made for new inputs, aborts the signal that
 * the old one handed out. After the commit, so that a render React drops aborts
 * nothing; and not at unmount, since StrictMode's does not end the derived.
 */
function useAbortReplaced(derived: Derived<unknown>): void {
  const previous = useRef<Derived<unknown>>(undefined);
  useEffect(() => {
    if (previous.current && previous.current !== derived) abort(previous.current.live);
    previous.current = derived;
  }, [derived]);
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
  useAbortReplaced(derived);
  return useDerived(scope, derived);
}

/**
 * For state declared outside the component. React Compiler treats module-level
 * bindings as constants, so it has to reach the component through a hook.
 * `keys`, when given, are all that the component reads of it while rendering.
 */
export function useModuleRune<T>(scope: RuneScope, value: Signal<T>): StateRune<T>;
export function useModuleRune<T>(scope: RuneScope, value: Source<T>): DerivedRune<T>;
export function useModuleRune<T>(scope: RuneScope, value: T, keys?: readonly string[]): DerivedRune<T>;
export function useModuleRune(
  scope: RuneScope,
  value: unknown,
  keys?: readonly string[],
): DerivedRune<unknown> {
  if (value instanceof Signal) return useSignal(scope, value);
  if (value instanceof Computed) {
    let derived = moduleDerived.get(value);
    if (!derived) {
      derived = { render: renderView(() => value.get()), live: value };
      moduleDerived.set(value, derived);
    }
    return useDerived(scope, derived);
  }
  if (DEV) checkHeld(value);
  if (isPlainArray(value) && holdsState(value)) {
    const view = viewOf(value);
    const version = register(scope, view);
    return handleFor(view, version, -1, () => new ArrayHandle(value, view));
  }
  if (typeof value === 'function') {
    const holder = useFunctionHolder(scope, value);
    if (holder) return holder;
  }
  if (readsState(value) || hasMethods(value)) {
    const standIn = useStandIn(scope, value);
    if (standIn) return standIn;
  }
  const deep = proxyVersion(value);
  let below = -1;
  if (deep) {
    // Only the keys it reads, when they can be told apart; otherwise all of it.
    const sources = keys ? keySources(value, keys) : null;
    if (sources) {
      for (const source of sources) register(scope, source);
      below = deep.version;
    } else {
      below = register(scope, deep);
    }
  }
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

/**
 * `fn` as this component calls it: it records what it reads when called while
 * the component renders, and is replaced when that changes. Other calls, in
 * handlers or inside a derived or an effect, go straight through.
 */
function tracked(scope: RuneScope, fn: object): { calls: Calls; wrapped: object } {
  const store = scope.store!;
  let calls = store.calls.get(fn);
  if (!calls) store.calls.set(fn, (calls = { read: new Map(), wrapped: null, handle: null }));
  if (outdated(calls.read)) {
    calls.read = new Map();
    calls.wrapped = null;
    calls.handle = null;
  }
  // A call that React Compiler skips this time still depends on what it read.
  for (const source of calls.read.keys()) register(scope, source);
  const record = calls;
  calls.wrapped ??= new Proxy(fn, {
    apply(target, self, args) {
      const call = () => Reflect.apply(target as (...a: unknown[]) => unknown, self, args);
      if (!snapshotMode() || currentObserver()) return call();
      const probe = computed(() => withSnapshots(() => frozenView(call())));
      try {
        return probe.get();
      } finally {
        for (const [source, version] of probe.deps) {
          record.read.set(source, version);
          store.pending?.set(source, version);
        }
      }
    },
  });
  return { calls, wrapped: calls.wrapped };
}

/**
 * For a module function that a component calls. React Compiler would keep its
 * first result for good, so the component gets one that records what it reads
 * and is replaced when that changes.
 */
export function useModuleFunction(scope: RuneScope, value: unknown): DerivedRune<unknown> {
  if (typeof value !== 'function' || !scope.store) return useModuleRune(scope, value);
  const { calls, wrapped } = tracked(scope, value);
  calls.handle ??= new Handle<unknown>(null, wrapped);
  return calls.handle;
}

/** Whether a property is a method, rather than a component or a hook. */
const isMethod = (key: string, value: unknown) =>
  typeof value === 'function' && !/^[A-Z]/.test(key) && !/^use[A-Z0-9]/.test(key);

function hasMethods(value: unknown): value is Fields {
  if (!isPlainHolder(value)) return false;
  return Object.entries(Object.getOwnPropertyDescriptors(value)).some(
    ([key, descriptor]) => 'value' in descriptor && isMethod(key, descriptor.value),
  );
}

type Fields = Record<PropertyKey, unknown>;

/** A plain object that is not state, a React element or a React type. */
function isPlainHolder(value: unknown): value is Fields {
  if (typeof value !== 'object' || value === null || '$$typeof' in value || isProxy(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** A plain object, other than a React element or type, with getters or state in it. */
function readsState(value: unknown): value is Fields {
  return isPlainHolder(value) && holdsState(value);
}

/** A plain array that is not state. */
const isPlainArray = (value: unknown): value is unknown[] => Array.isArray(value) && !isProxy(value);

// Plain objects are not watched for changes, so what they hold is looked at once.
const holding = new WeakMap<object, boolean>();

/** Whether a plain object or array has getters or state in it, at any depth. */
function holdsState(value: object, seen = new Set<object>()): boolean {
  const known = holding.get(value);
  if (known !== undefined) return known;
  if (seen.has(value)) return false;
  seen.add(value);
  const holds = Object.values(Object.getOwnPropertyDescriptors(value)).some(
    (descriptor) =>
      descriptor.get !== undefined ||
      isProxy(descriptor.value) ||
      ((isPlainHolder(descriptor.value) || isPlainArray(descriptor.value)) &&
        holdsState(descriptor.value, seen)),
  );
  holding.set(value, holds);
  return holds;
}

/**
 * A copy of `value` with the getters of it, and of the plain objects and arrays
 * in it, read: what render sees of it once frozen.
 */
function expand(value: unknown, done = new Map<object, unknown>()): unknown {
  if (!(isPlainHolder(value) || isPlainArray(value)) || !holdsState(value)) return value;
  if (done.has(value)) return done.get(value);
  const out: Fields = Array.isArray(value) ? ([] as unknown as Fields) : {};
  done.set(value, out);
  for (const key of Object.keys(value)) out[key] = expand((value as Fields)[key], done);
  return out;
}

const views = new WeakMap<object, Computed<Fields>>();

/** What render reads of a plain object or array that holds state. */
function viewOf(live: object): Computed<Fields> {
  let view = views.get(live);
  if (!view) views.set(live, (view = renderView(() => expand(live) as Fields)));
  return view;
}

/** A plain array that holds state: frozen in render, itself outside. */
class ArrayHandle implements DerivedRune<unknown> {
  constructor(
    private readonly live: unknown[],
    private readonly view: Computed<Fields>,
  ) {}

  get(): unknown {
    return snapshotMode() ? this.view.get() : this.live;
  }
}

/**
 * The same properties as `live`: frozen values in render, live ones outside.
 * With `wrap`, methods record what they read when called in render.
 */
function standIn(
  live: Fields,
  view: Computed<Fields> | null,
  wrap: ((fn: object) => object) | null,
): Fields {
  const out: Fields = {};
  for (const key of Object.keys(live)) {
    Object.defineProperty(out, key, {
      enumerable: true,
      get: () => {
        const value = snapshotMode() && view ? view.get()[key] : live[key];
        return wrap && isMethod(key, value) ? wrap(value as object) : value;
      },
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
  const view = viewOf(live);
  view.refresh();
  const getters = view.deps.size > 0 ? view : null;
  const store = scope.store;
  if (store && hasMethods(live)) {
    // Each component records what the methods read, so each has its own. The
    // object is replaced when a getter's value or a method's identity changes.
    const made: unknown[] = [getters ? register(scope, getters) : -1];
    for (const [key, value] of Object.entries(live)) {
      if (isMethod(key, value)) made.push(tracked(scope, value as object).wrapped);
    }
    const known = store.shown.get(live);
    if (known && known.made.length === made.length && known.made.every((x, i) => x === made[i])) {
      return known.handle as Handle<Fields>;
    }
    // In render the stand-in gives the methods as this component calls them.
    const handle = new Handle<unknown>(
      null,
      standIn(live, getters, (fn) => store.calls.get(fn)?.wrapped ?? fn),
    );
    store.shown.set(live, { handle, made });
    return handle as Handle<Fields>;
  }
  if (!getters) return null;
  const version = register(scope, getters);
  return handleFor(getters, version, -1, () => new Handle<Fields>(null, standIn(live, getters, null)));
}

/**
 * A function with methods as properties, such as a store hook with `getState`: the
 * methods record what they read when called in render, as those of an object do.
 * Null if it has none.
 */
function useFunctionHolder(scope: RuneScope, fn: Function): DerivedRune<unknown> | null {
  const store = scope.store;
  const holder = fn as unknown as Fields;
  const keys = Object.keys(holder).filter((key) => isMethod(key, holder[key]));
  if (!store || keys.length === 0) return null;
  const made = keys.map((key) => tracked(scope, holder[key] as object).wrapped);
  const known = store.shown.get(fn);
  if (known && known.made.length === made.length && known.made.every((x, i) => x === made[i])) {
    return known.handle as Handle<unknown>;
  }
  const handle = new Handle<unknown>(
    null,
    new Proxy(fn, {
      get(target, key, receiver) {
        const value = Reflect.get(target, key, receiver);
        return typeof key === 'string' && keys.includes(key) ? (store.calls.get(value)?.wrapped ?? value) : value;
      },
    }),
  );
  store.shown.set(fn, { handle, made });
  return handle;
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
  try {
    const scope = useRuneScope();
    return useShown(scope, useMade(create).value);
  } catch (error) {
    endRender();
    throw error;
  }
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
  if (readsState(live) || hasMethods(live)) {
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
    try {
      const scope = useRuneScope();
      const made = useContext(Context);
      if (!made) {
        throw new Error(
          're-runes: this component uses a context store, so render its Provider above it, for ' +
            'example in a layout.',
        );
      }
      return useShown(scope, made.value);
    } catch (error) {
      endRender();
      throw error;
    }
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
