// The hooks that transformed components call. Each one tells the component's
// store what the render depends on. Hooks run on every render, so nothing is
// lost when React Compiler or useMemo skips a read.

import type { Resource } from '@re-runes/core/reactivity';
import {
  createContext,
  createElement,
  type ReactNode,
  useContext,
  useEffect,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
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
  currentEpoch,
  currentObserver,
  enqueue,
  familiesMade,
  type Subscriber,
  inComponent,
  SERVER,
  type DerivedRune,
  type StateRune,
  setHydrating,
  type ReadKey,
  checkHeld,
  frozenSnapshot,
  Lazy,
  frozenView,
  isFamily,
  isInstance,
  isFollowed,
  isHeldPlainly,
  isProxy,
  keySources,
  proxyVersion,
  raw,
  readName,
  setReadHook,
  setRenderWaiting,
  snapshotMode,
  state,
  stateOf,
  withSnapshots,
  deferred,
} from '@re-runes/core';
import {
  markCopy,
  markStandIn,
  type Path,
  readsBehind,
  sameSources,
  useInputs,
  usePaths,
  useStarted,
} from './effects';
import {
  isRendering,
  isServerRenderDispatcher,
  maySetState,
  observeIdleDispatcher,
  outsideRender,
  withFallbackRender,
} from './render';

export interface RuneScope {
  /** What this render depends on, with the versions it saw. */
  readonly seen: Map<Source<unknown>, number>;
  /** The component's store, kept between renders. Not on the server. */
  readonly store?: ScopeStore;
}

export type { DerivedRune, StateRune };

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

/**
 * In development: what the components that rendered together read of shared
 * state, and what they follow, so that a read nobody follows can be named. One
 * for the renders from the first rune scope, or the first read outside one, until the commit; a custom hook
 * with runes is a scope of its own, so the reads are matched against all of them.
 */
interface Session {
  seen: Map<Source<unknown>, number>[];
  reads: Map<object, Set<ReadKey>>;
  checked: boolean;
}
let session: Session | null = null;
const warnedReads = new WeakMap<object, Set<ReadKey>>();

if (DEV && !SERVER) {
  setReadHook((owner, key) => {
    if (!isRendering() || isServerRenderDispatcher()) return;
    // With no scope there is no commit to check it in.
    session ??= openSession((own) => own.checked || warnUnfollowed(own));
    let keys = session.reads.get(owner);
    if (!keys) session.reads.set(owner, (keys = new Set()));
    keys.add(key);
  });
}

/** Ends at the commit, or else with the task that renders. */
function openSession(ended?: (own: Session) => void): Session {
  const own: Session = { seen: [], reads: new Map(), checked: false };
  queueMicrotask(() => {
    if (session === own) session = null;
    ended?.(own);
  });
  return own;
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
          'in a component it did not rewrite (one from a package, one that `exclude` leaves out, or a file with no runes), and for ' +
          'an instance that came in through props, useState or useRef, or that a class holds in a plain ' +
          'field. Read the state in a component with runes that imports it, create the instance with ' +
          'useFactory, or declare the field with $state.raw. See docs/limits.md.',
      );
    }
  }
}

interface TrackedEntry {
  calls: Calls;
  /** What the calls of this render read, and how many there were. */
  called?: Map<Source<unknown>, number>;
  times: number;
  /** The same of the run that this one repeats. See `carry`. */
  repeats?: TrackedEntry;
  /** What `calls.wrapped` is of, until it is committed. */
  recording?: Recording;
}

interface HandleEntry {
  a: number;
  b: number;
  handle: unknown;
}

interface KeyedHandleEntry {
  sources: readonly Source<unknown>[];
  versions: number[];
  handle: unknown;
}

interface RenderState {
  readonly seen: Map<Source<unknown>, number>;
  readonly direct: Map<Source<unknown>, number>;
  readonly tracked: Map<object, TrackedEntry>;
  readonly shown: Map<object, Shown>;
  readonly handles: Map<object, HandleEntry>;
  readonly keyedHandles: Map<object, Map<string, KeyedHandleEntry>>;
  /** The calls of the run that this one repeats. */
  readonly repeats?: Map<object, TrackedEntry>;
}

/** The scopes of the component or hook that runs, and of the hooks that it has called, for `Recording.callers`. */
interface Frame {
  /** What the plugin made of the component or hook: one object for all that render it. */
  type: object;
  /** The props, or the arguments of a hook. */
  args: readonly unknown[];
  stores: ScopeStore[];
  around: Frame | null;
}
let frame: Frame | null = null;

// Active render-time staging state per store, cleared when that render commits.
const activeRender = new WeakMap<ScopeStore, RenderState>();

/**
 * Wraps a component or custom hook that uses runes, so that its component
 * and fallback-render tracking unwind if it throws or suspends. A wrapper because
 * React Compiler does not compile functions that contain try.
 */
export function withRunes<F extends (...args: never[]) => unknown>(inner: F): F {
  const outer = (...args: never[]): unknown => {
    const around = frame;
    const own: Frame = (frame = { type: inner, args, stores: [], around });
    try {
      return withFallbackRender(() => inComponent(() => inner(...args)));
    } finally {
      frame = around;
      around?.stores.push(...own.stores);
    }
  };
  Object.defineProperty(outer, 'name', { value: inner.name.replace(/\$$/, '') });
  Object.defineProperty(outer, 'length', { value: inner.length });
  return outer as F;
}

/** Whether any source in `seen` has a newer version than `seen` recorded, without mutating `seen`. */
function hasOutdated(seen: Map<Source<unknown>, number>): boolean {
  for (const [source, version] of seen) {
    source.refresh();
    if (source.version !== version) return true;
  }
  return false;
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
  /** How many calls that was. */
  times: number;
  /** `read` may have more than what is still called, so the next render starts over. */
  loose?: boolean;
  /** The function as it records what it reads. */
  wrapped: object | null;
  handle: Handle<unknown> | null;
}

/**
 * Notes what a render read in the calls of one function. With fewer calls than before, React Compiler may have
 * skipped one and taken its result from the cache, so what only an earlier render read is still followed. It may also
 * be a call that is no longer made, which looks the same here, so the next render makes all of them again. Not when
 * the calls that are left read all of it: there is nothing to forget, and a new `wrapped` is a change to who compares
 * it, such as a hook that keeps what it made for a client.
 */
function keepRead(calls: Calls, called: Map<Source<unknown>, number>, times: number): void {
  const read = new Map(called);
  calls.loose = false;
  if (times < calls.times) {
    for (const [source, version] of calls.read) {
      if (read.has(source)) continue;
      read.set(source, version);
      calls.loose = true;
    }
  } else calls.times = times;
  calls.read = read;
}

/**
 * Adds what the run before read to an entry whose run repeats it. React runs a component again on the memo cache of
 * the run before, under StrictMode and after a state update while it renders, so React Compiler or a `useMemo` may skip a
 * call there whose result the component shows. What was followed already is added only with fewer calls than in that
 * run. What is followed for nothing, of a call that the repeat made with another argument, costs one render at most:
 * a change of it has all calls made again.
 */
function carry(entry: TrackedEntry): void {
  const before = entry.repeats;
  entry.repeats = undefined;
  if (!before?.called) return;
  const called = (entry.called ??= new Map());
  for (const [source, version] of before.called) {
    if (!called.has(source) && (entry.times < before.times || !entry.calls.read.has(source))) called.set(source, version);
  }
  entry.times = Math.max(entry.times, before.times);
}

/** What a component got for an object with methods. */
interface Shown {
  handle: Handle<unknown>;
  /** What it was made from: the getters' version, then each method as given. */
  made: unknown[];
}

/** Stores whose components were told of a write through `setState`, until they have rendered. */
const behind = new Set<ScopeStore>();

/**
 * A commit may show state that a component in `behind` does not show yet. Its update then comes at
 * once, before the browser paints.
 */
function catchUp(): void {
  for (const store of behind) store.catchUp();
}
setRenderWaiting(catchUp);

/** One per component (and per custom hook): what useSyncExternalStore reads. */
class ScopeStore implements Subscriber {
  queued = false;
  /** Keyed by the function called. */
  readonly calls = new Map<object, Calls>();
  /** Keyed by the object whose methods are called. */
  readonly shown = new Map<object, Shown>();
  /** Keyed by source/view object for per-component handles. */
  readonly handles = new WeakMap<object, HandleEntry>();
  /** Keyed by module binding and encoded key list for narrowed handles. */
  readonly keyedHandles = new WeakMap<object, Map<string, KeyedHandleEntry>>();
  /** What renders that are not committed made, so that each retry after a promise gets the same. */
  wrappers = new WeakMap<object, { prev: object | null; wrapped: object; recording?: Recording }>();
  /** The same for `shown`. */
  staged = new WeakMap<object, Shown>();
  /** What gives this component the results of a function, by the function as it was given. */
  readonly recorders = new WeakMap<object, Recorder>();
  private weak: WeakRef<ScopeStore> | undefined;
  private committed = new Map<Source<unknown>, number>();
  private checked = new Map<Source<unknown>, number>();
  private listener: (() => void) | null = null;
  private version = 0;
  /** Grows with each commit, for `useRepeated`. */
  commits = 0;
  /** The component or hook whose scope it is. */
  type: object = ScopeStore;
  /** Renders the component again, at the priority that React gives to any `setState`. */
  rerender!: (next: { store: ScopeStore }) => void;

  get ref(): WeakRef<ScopeStore> {
    return (this.weak ??= new WeakRef<ScopeStore>(this));
  }

  // React hears about a write once the whole batch is done.
  notify(): void {
    if (this.listener) enqueue(this);
  }

  flush(): void {
    this.queued = false;
    if (!this.listener) return;
    // React updates a store at once, and throws away a transition that it is still rendering. If
    // that transition caused the write, it would do so again each time it starts over.
    if (!maySetState()) this.listener();
    else if (hasOutdated(this.committed)) {
      behind.add(this);
      this.rerender({ store: this });
    }
  }

  catchUp(): void {
    behind.delete(this);
    if (hasOutdated(this.committed)) this.listener?.();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listener = listener;
    for (const source of this.committed.keys()) source.subscribe(this);
    // Defensive: React before 19.3 can unsubscribe and subscribe again without
    // reading in between (mobxjs/mobx#4608), losing a write that nobody heard.
    if (outdated(this.committed)) {
      this.checked = new Map(this.committed);
      this.version++;
      listener();
    }
    return () => {
      for (const source of this.committed.keys()) source.unsubscribe(this);
      this.listener = null;
      behind.delete(this);
    };
  };

  snapshot(seen: Map<Source<unknown>, number>): number {
    let changed = false;
    for (const source of this.committed.keys()) {
      source.refresh();
      if (this.checked.get(source) !== source.version) {
        this.checked.set(source, source.version);
        changed = true;
      }
    }
    if (changed) this.version++;
    if (seen !== this.committed && hasOutdated(seen)) {
      return -1 - this.version;
    }
    return this.version;
  }

  // React asks for this on the server and while hydrating, and nowhere else.
  serverSnapshot(seen: Map<Source<unknown>, number>): number {
    if (!SERVER && !isServerRenderDispatcher()) setHydrating(true);
    return this.snapshot(seen);
  }

  commit(render: RenderState): void {
    this.wrappers = new WeakMap();
    this.staged = new WeakMap();
    this.calls.clear();
    for (const [fn, entry] of render.tracked) {
      carry(entry);
      if (entry.called !== undefined) keepRead(entry.calls, entry.called, entry.times);
      this.calls.set(fn, entry.calls);
      entry.recording?.committed();
    }
    this.shown.clear();
    for (const [key, shown] of render.shown) {
      this.shown.set(key, shown);
    }
    for (const [key, entry] of render.handles) {
      this.handles.set(key, entry);
    }
    // In place of those of the last render, so that keys which come and go do not pile up.
    for (const [key, map] of render.keyedHandles) this.keyedHandles.set(key, map);
    const seen = new Map(render.direct);
    for (const calls of this.calls.values()) {
      for (const [source, version] of calls.read) seen.set(source, version);
    }
    if (this.listener) {
      for (const source of this.committed.keys()) {
        if (!seen.has(source)) source.unsubscribe(this);
      }
      for (const source of seen.keys()) source.subscribe(this);
    }
    this.committed = seen;
    const changed = outdated(seen);
    this.checked = new Map(seen);
    // A write between render and commit.
    if (changed) {
      this.version++;
      this.listener?.();
    }
  }
}

/**
 * The calls of the run that this one repeats, or undefined in the first run of a render; it notes those of this one for
 * the next. A repeat has the hooks of the run before it. A render that starts from what is committed has not, also after
 * one that was thrown away: `commits` has grown since those hooks were made, so each such render makes its own `runs`.
 */
function useRepeated(store: ScopeStore, tracked: RenderState['tracked']): RenderState['tracked'] | undefined {
  const runs = useMemo<{ last?: RenderState['tracked'] }>(() => ({}), [store.commits]);
  const before = runs.last;
  runs.last = tracked;
  return before;
}

export function useRuneScope(): RuneScope {
  const activeSession = DEV && !SERVER && !isServerRenderDispatcher();
  if (activeSession) session ??= openSession();
  const own = activeSession ? session : null;
  const [{ store }, rerender] = useState(() => ({ store: new ScopeStore() }));
  store.rerender = rerender;
  if (frame) {
    store.type = frame.type;
    frame.stores.push(store);
  }
  const seen = new Map<Source<unknown>, number>();
  const calls: RenderState['tracked'] = new Map();
  const render: RenderState = {
    seen,
    direct: new Map(),
    tracked: calls,
    repeats: useRepeated(store, calls),
    shown: new Map(),
    handles: new Map(),
    keyedHandles: new Map(),
  };
  const getSnapshot = () => {
    if (!isServerRenderDispatcher()) setHydrating(false);
    return store.snapshot(seen);
  };
  const getServerSnapshot = () => store.serverSnapshot(seen);
  useSyncExternalStore(store.subscribe, getSnapshot, getServerSnapshot);
  activeRender.set(store, render);
  own?.seen.push(seen);
  const scope: RuneScope = { seen, store };
  useInsertionEffect(() => {
    observeIdleDispatcher();
    setHydrating(false);
    behind.delete(store);
    if (activeRender.get(store) === render) activeRender.delete(store);
    store.commits++;
    if (own && session === own) session = null;
  });
  useLayoutEffect(() => {
    store.commit(render);
    catchUp();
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
  const render = scope.store ? activeRender.get(scope.store) : undefined;
  if (render && render.seen === scope.seen) {
    render.direct.set(source, source.version);
  }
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
  /** Called after each assignment, for one that a component declares. */
  assigned?(): void;
}

class DerivedHandle<T> implements StateRune<T> {
  constructor(private readonly derived: Derived<T>) {}

  get(): T {
    return snapshotMode() ? this.derived.render.get() : this.derived.live.get();
  }

  // For a derived whose `render` follows `live`: the transform writes no other.
  set(next: T): T {
    this.derived.live.set(stateOf(next) as T);
    this.derived.assigned?.();
    return next;
  }
}

// React Compiler caches `handle.get()` on the identity of `handle`, so a handle
// is replaced exactly when what it returns changes.
const fallbackHandles = new WeakMap<object, HandleEntry>();

function handleFor<H>(scope: RuneScope, key: object, a: number, b: number, create: () => H): H {
  const store = scope.store;
  if (!store) {
    const known = fallbackHandles.get(key);
    if (known && known.a === a && known.b === b) return known.handle as H;
    const handle = create();
    fallbackHandles.set(key, { a, b, handle });
    return handle;
  }
  const render = activeRender.get(store);
  const known = render?.handles.get(key) ?? store.handles.get(key);
  if (known && known.a === a && known.b === b) {
    render?.handles.set(key, known);
    return known.handle as H;
  }
  const handle = create();
  const entry: HandleEntry = { a, b, handle };
  if (render) render.handles.set(key, entry);
  else store.handles.set(key, entry);
  return handle;
}

function keysKey(keys: readonly unknown[]): string {
  if (keys.length === 0) return '';
  if (keys.length === 1) return `\x01${String(keys[0])}`;
  // As texts: a key may be a `bigint`, which JSON does not write.
  return JSON.stringify(keys.map(String));
}

function handleForSources<H>(
  scope: RuneScope,
  key: object,
  keys: readonly unknown[],
  sources: readonly Source<unknown>[],
  versions: number[],
  create: () => H,
): H {
  const store = scope.store!;
  const slot = keysKey(keys);
  const render = activeRender.get(store);
  const known = render?.keyedHandles.get(key)?.get(slot) ?? store.keyedHandles.get(key)?.get(slot);
  if (
    known &&
    known.versions.length === versions.length &&
    // A key that nobody read for a while has another source, which counts from the start.
    known.versions.every((v, i) => v === versions[i] && known.sources[i] === sources[i])
  ) {
    if (render) {
      let map = render.keyedHandles.get(key);
      if (!map) render.keyedHandles.set(key, (map = new Map()));
      map.set(slot, known);
    }
    return known.handle as H;
  }
  const handle = create();
  const entry: KeyedHandleEntry = { sources, versions, handle };
  if (render) {
    let map = render.keyedHandles.get(key);
    if (!map) render.keyedHandles.set(key, (map = new Map()));
    map.set(slot, entry);
  } else {
    let map = store.keyedHandles.get(key);
    if (!map) store.keyedHandles.set(key, (map = new Map()));
    map.set(slot, entry);
  }
  return handle;
}

function useSignal<T>(scope: RuneScope, source: Signal<T>): StateRune<T> {
  const version = register(scope, source);
  // A value that is reactive state can also change inside.
  const deep = proxyVersion(source.peek());
  const below = deep ? register(scope, deep) : -1;
  return handleFor(scope, source, version, below, () => new Handle(source));
}

/** What render reads, and subscribes to, for a derived value. */
function renderView<T>(read: () => T): Computed<T> {
  return computed(() => withSnapshots(() => frozenView(read())));
}

function useDerived<T>(scope: RuneScope, derived: Derived<T>): StateRune<T> {
  const version = register(scope, derived.render);
  return handleFor(scope, derived.render, version, -1, () => new DerivedHandle(derived));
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
  useAbortDerived(derived);
  return useDerived(scope, derived);
}

/**
 * Aborts the signal a derived value handed out when replaced by new inputs
 * (synchronously on commit) or on real unmount (after a microtask, so a
 * StrictMode remount cancels the abort before it runs).
 */
function useAbortDerived(derived: Derived<unknown>): void {
  const pending = useRef(new Map<Derived<unknown>, { cancelled: boolean }>());
  useEffect(() => {
    const map = pending.current;
    for (const [old, token] of map) {
      token.cancelled = true;
      map.delete(old);
      if (old !== derived) abort(old.live);
    }
    return () => {
      const token = { cancelled: false };
      map.set(derived, token);
      queueMicrotask(() => {
        if (token.cancelled) return;
        map.delete(derived);
        abort(derived.live);
      });
    };
  }, [derived]);
}

/** A `$derived` that is assigned, with what says whether an assigned value still stands. */
class Writable<T> implements Derived<T> {
  readonly live: Computed<T>;
  readonly render: Computed<T>;
  /** What the expression reads behind the snapshots that it uses, from the first assignment on. */
  private reads: ReturnType<typeof readsBehind> | undefined;
  private readsAt = 0;

  constructor(
    private readonly fn: (...args: any[]) => T,
    readonly deps: unknown[],
    private readonly paths: Path[],
    private readonly args: unknown[],
    private readonly indirect: Path[],
  ) {
    this.live = computed(() => fn(...args));
    this.render = renderView(() => this.live.get());
  }

  assigned(): void {
    if (this.reads === undefined) this.reads = readsBehind(this.fn, this.args);
    if (!this.reads) return;
    // What changed before the assignment does not undo it.
    this.reads.refresh();
    this.readsAt = this.reads.version;
  }

  /** What was assigned stands in a render that uses `paths`: nothing that the expression read has changed. */
  stands(paths: Path[], indirect: Path[]): boolean {
    this.live.refresh();
    if (!this.live.assigned) return false;
    if (this.reads) {
      this.reads.refresh();
      if (this.reads.version !== this.readsAt) return false;
    }
    return sameSources(this.paths, paths, this.reads !== false) && sameSources(this.indirect, indirect, false);
  }

  /** Has the component follow those reads, so that they are not forgotten when another reader stops. */
  follow(scope: RuneScope): void {
    if (this.reads && this.live.assigned) register(scope, this.reads);
  }
}

/**
 * A `$derived` that is assigned. `paths` are the values `fn` uses that are not state, each with
 * those that lead to it, and `args` the variables they start at, which `fn` takes as arguments:
 * `indirect` are those that it uses through a function or another `$derived` of the component.
 *
 * While the values stay the same it is one computed, as any `$derived` is. Render sees state
 * through views and snapshots that are new after each change inside, and a new computed is made for
 * a new one, since what it gives may hold the old one (a closure, a `Map`). What was assigned holds
 * none, so it is kept as long as the expression would read the same: from the same state, with
 * nothing changed of what it read there.
 */
export function useWritableDerivedRune<T>(
  scope: RuneScope,
  fn: (...args: any[]) => T,
  paths: Path[],
  args: unknown[] = [],
  indirect: Path[] = [],
): StateRune<T> {
  const deps = usePaths([...paths, ...indirect]);
  const [kept] = useState<{ current?: Writable<T> }>(() => ({}));
  const before = kept.current;
  const derived = useMemo(
    () => new Writable(fn, deps, paths, args, indirect),
    before?.stands(paths, indirect) ? before.deps : deps,
  );
  useInsertionEffect(() => {
    kept.current = derived;
  });
  derived.follow(scope);
  useAbortDerived(derived);
  return useDerived(scope, derived);
}

/**
 * For state declared outside the component. React Compiler treats module-level
 * bindings as constants, so it has to reach the component through a hook.
 * `keys`, when given, are all that the component reads of it while rendering, and `asked` all that
 * it calls its `get` and `has` with.
 */
export function useModuleRune<T>(scope: RuneScope, value: Signal<T>): StateRune<T>;
export function useModuleRune<T>(scope: RuneScope, value: Source<T>): DerivedRune<T>;
export function useModuleRune<T>(scope: RuneScope, value: T, keys?: readonly unknown[], asked?: readonly unknown[]): DerivedRune<T>;
export function useModuleRune(
  scope: RuneScope,
  value: unknown,
  keys?: readonly unknown[],
  asked?: readonly unknown[],
): DerivedRune<unknown> {
  const handle = useModuleValue(scope, value, keys, asked);
  return recorderOf(scope, value)?.handleOf(handle) ?? handle;
}

function useModuleValue(scope: RuneScope, value: unknown, keys?: readonly unknown[], asked?: readonly unknown[]): DerivedRune<unknown> {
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
    return handleFor(scope, view, version, -1, () => new ArrayHandle(value, view));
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
    // Only the keys it reads, when they can be told apart; otherwise all of it. Not on a server, which follows nothing:
    // each has a source, and a visitor may ask for any key.
    const sources = keys && scope.store && !onServer() ? keySources(value, keys, asked) : null;
    if (sources) {
      const versions = sources.map((source) => register(scope, source));
      return handleForSources(scope, value as object, keys!, sources, versions, () => new Handle<unknown>(null, value));
    }
    below = register(scope, deep);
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
  return handleFor(scope, value as object, 0, below, create);
}

const primitives = new Map<unknown, Handle<unknown>>();

/**
 * Whether `value` is what one of the sources holds. Of all that a function gives, lists are looked through for state
 * once, for as long as nothing changes that the function read and they have the same length: React Compiler keeps the
 * whole result for as long. An object is each time, as `config.user = user` puts state into one with nothing to see it
 * by, but not one that a `$state.raw` holds: that is replaced, not changed.
 */
function isHeldRaw(value: object, read: Iterable<[Source<unknown>, number]>): boolean {
  for (const [source] of read) if (source instanceof Signal && source.peek() === value) return true;
  return false;
}

/**
 * Records what the calls of `key` read while a component renders, and gives render what it sees of their results.
 * Replaced, as `Calls.wrapped`, when any of what was read changes. `key` is a function that the component calls, or
 * an object in which a family of `keyed` is held.
 */
class Recorder {
  /** What was looked through and holds no state, see `frozenView`. */
  private readonly plain = new WeakMap<object, number>();
  private shown = new WeakMap<object, object>();
  /** The render that `shown` and `handles` are of, until one is committed. */
  private madeIn: RenderState | undefined;
  private handles = new WeakMap<object, FamilyHandle>();

  constructor(
    private readonly store: ScopeStore,
    private readonly key: object,
    /** For a function: it knows all the components that a call may be for. */
    private readonly recording?: Recording,
  ) {}

  run(call: () => unknown, stores = this.recording?.callers() ?? [this.store]): unknown {
    if (!snapshotMode() || currentObserver()) return call();
    let given: unknown;
    const probe = computed(() => withSnapshots(() => frozenView((given = call()), this.plain)));
    try {
      const view = probe.get();
      if (view === given && isPlainHolder(view) && isHeldRaw(view, probe.deps)) this.plain.set(view, -1);
      return this.show(view);
    } finally {
      if (isRendering()) this.recording?.note(probe.deps);
      for (const store of isRendering() ? stores : []) {
        const render = activeRender.get(store);
        const entry = render?.tracked.get(this.key);
        if (!render || !entry) continue;
        entry.called ??= new Map();
        entry.times++;
        for (const [source, version] of probe.deps) {
          entry.called.set(source, version);
          render.seen.set(source, version);
        }
      }
    }
  }

  /**
   * `value` with the families of `keyed` in it as this component sees them. React Compiler keeps what `family.of(id)`
   * gave for as long as the family is the same, so a component needs one that records and is replaced.
   */
  show(value: unknown): unknown {
    return leadsToFamily(value) ? this.stand(value) : value;
  }

  /** The same for an object that is known to lead to one, maybe through a getter. */
  stand(value: object): object {
    this.renew();
    let known = this.shown.get(value);
    if (!known) {
      known = isFamily(value) ? this.family(value as Fields) : this.holder(value as Fields);
      this.shown.set(value, markStandIn(known, value));
    }
    return known;
  }

  /**
   * React Compiler keeps what a render gave for the second one of StrictMode, and would skip the calls that this has
   * to record there: each render gets objects of its own, until one is committed.
   */
  private renew(): void {
    const render = activeRender.get(this.store);
    if (!render || render === this.madeIn) return;
    if (this.madeIn && this.store.calls.get(this.key)?.wrapped !== render.tracked.get(this.key)?.calls.wrapped) {
      this.shown = new WeakMap();
      this.handles = new WeakMap();
    }
    this.madeIn = render;
  }

  handleOf(inner: DerivedRune<unknown>): FamilyHandle {
    this.renew();
    let known = this.handles.get(inner);
    if (!known) this.handles.set(inner, (known = new FamilyHandle(inner, this)));
    return known;
  }

  /** `show` for what such an object holds: one with getters is let through, as nobody knows yet what they give. */
  private showHeld(value: unknown): unknown {
    return leadsToFamily(value) || readsState(value) ? this.stand(value) : value;
  }

  private family(live: Fields): object {
    const out: Fields = {};
    for (const [key, method] of Object.entries(live)) {
      out[key] = (...args: unknown[]) => this.run(() => (method as (...a: unknown[]) => unknown)(...args));
    }
    return out;
  }

  private holder(live: Fields): object {
    if (!hasFrozenOwnData(live)) {
      return new Proxy(live, { get: (target, key) => this.showHeld(Reflect.get(target, key, target)) });
    }
    // A proxy has to give what a frozen object holds.
    const out: object = Array.isArray(live) ? [] : {};
    for (const key of Object.keys(live)) {
      Object.defineProperty(out, key, { enumerable: true, configurable: true, get: () => this.showHeld(live[key]) });
    }
    return out;
  }
}

/** What was looked into for a family, with how many had been made by then. */
const lookedInto = new WeakMap<object, { leads: boolean; made: number }>();

/** Whether a value is a family of `keyed`, or a plain object or array that holds one at any depth. */
function leadsToFamily(value: unknown): value is object {
  const made = familiesMade();
  if (made === 0 || SERVER || !(isPlainArray(value) || isPlainHolder(value))) return false;
  const known = lookedInto.get(value);
  if (known && (known.leads || known.made === made)) return known.leads;
  const seen = new Set<object>([value]);
  for (const holder of seen) {
    if (isFamily(holder)) return lead(value, made);
    for (const key of Object.keys(holder)) {
      // Not by reading it, which would run a getter. One key at a time, as a result may be new for each render,
      // and all descriptors of an object at once take three times as long.
      const held = Object.getOwnPropertyDescriptor(holder, key)!.value;
      if (typeof held !== 'object' || held === null) continue;
      const inside = lookedInto.get(held);
      if (inside?.leads) return lead(value, made);
      // State holds copies of plain objects, and so do its snapshots: a family in one is none.
      if (inside?.made !== made && (isPlainArray(held) || isPlainHolder(held)) && stateOf(held) === held) seen.add(held);
    }
  }
  const none = { leads: false, made };
  for (const holder of seen) lookedInto.set(holder, none);
  return false;
}

function lead(value: object, made: number): true {
  lookedInto.set(value, { leads: true, made });
  return true;
}

/**
 * What records the calls of the families that `value` holds, for a component that got `value`. Null for one that
 * holds none, and for a family itself, whose methods are recorded as those of any object.
 */
function recorderOf(scope: RuneScope, value: unknown): Recorder | null {
  if (!scope.store || familiesMade() === 0 || !(isPlainArray(value) || isPlainHolder(value)) || isFamily(value)) {
    return null;
  }
  // A getter may give one.
  if (!leadsToFamily(value) && !leadsToFamily(views.get(value)?.peek())) return null;
  return tracked(scope, value).wrapped as Recorder;
}

/** An object that holds a family of `keyed`: in render the family records, outside it is the one of the app. */
class FamilyHandle implements DerivedRune<unknown> {
  constructor(
    private readonly inner: DerivedRune<unknown>,
    private readonly recorder: Recorder,
  ) {}

  get(): unknown {
    const value = this.inner.get();
    return snapshotMode() ? this.recorder.stand(value as object) : value;
  }
}

/**
 * A function as components get it: what it reads is recorded for the component whose render calls it.
 *
 * React throws the state of a component away when that suspends as it mounts, or something beside or below it does, and
 * starts over. What a library kept for its client, such as the promise that it threw, is found again only if the client
 * is the same one then. So components that have not committed yet share what they are given (`unmounted`).
 */
class Recording {
  readonly wrapped: object;
  /** What was read in a render, as it was first, for as long as it may be given to others. It is replaced when that changes. */
  private read: { source: WeakRef<Source<unknown>>; version: number }[] = [];
  private known = new WeakSet<Source<unknown>>();
  /** When all of `read` was last seen to be as it was. */
  private checkedAt = -1;
  /** Whether components that have yet to mount are given it. */
  shared = false;
  private done = false;
  /** The components that were given it. Weakly: nothing says when a render was thrown away. */
  private holders: WeakRef<ScopeStore>[] = [];
  private pruneAt = 32;

  constructor(private readonly fn: Function) {
    this.wrapped = new Proxy(fn, {
      apply: (target, self, args) => {
        const call = () => Reflect.apply(target, self, args);
        if (!snapshotMode() || currentObserver()) return call();
        const callers = this.callers();
        return this.recorder(callers[0] ?? this.anyHolder()).run(call, callers);
      },
    });
  }

  hold(store: ScopeStore): void {
    if (this.holders.push(store.ref) < this.pruneAt) return;
    this.holders = this.holders.filter((ref) => ref.deref());
    this.pruneAt = 2 * this.holders.length + 32;
  }

  note(read: Iterable<[Source<unknown>, number]>): void {
    if (this.done) return;
    for (const [source, version] of read) {
      if (this.known.has(source)) continue;
      this.known.add(source);
      this.read.push({ source: new WeakRef(source), version });
    }
  }

  /** Nobody asks for it again, unless it is shared. */
  committed(): void {
    if (!this.shared) this.forget();
  }

  forget(): void {
    this.shared = false;
    this.done = true;
    this.read = [];
  }

  /** Whether it can be given to another render. */
  stands(): boolean {
    if (this.checkedAt === currentEpoch()) return true;
    for (const { source, version } of this.read) {
      // What is gone cannot change any more.
      const held = source.deref();
      held?.refresh();
      if (held && held.version !== version) return false;
    }
    this.read = this.read.filter(({ source }) => source.deref());
    this.checkedAt = currentEpoch();
    return true;
  }

  /**
   * The components that a call may be for: those that are rendering and have it. First those that run, with the hooks
   * that they have called. A component that the plugin did not rewrite does not say whose call it is, and one that got
   * a function may make the call of another one, so the others count too: too much costs a render, too little is a
   * component that no longer updates. Only the last ones, or each row of a long list would follow what all others read.
   */
  callers(): ScopeStore[] {
    const found = new Set<ScopeStore>();
    let given = false;
    for (let at = frame; at; at = at.around) {
      given ||= at.args.some(givesFunction);
      for (const store of at.stores) if (this.isHeldBy(store)) found.add(store);
    }
    const most = found.size === 0 ? Infinity : given ? found.size + OTHERS : 0;
    for (let i = this.holders.length; i-- && found.size < most; ) {
      const store = this.holders[i]!.deref();
      if (store && this.isHeldBy(store)) found.add(store);
    }
    return [...found];
  }

  private isHeldBy(store: ScopeStore): boolean {
    return activeRender.get(store)?.tracked.get(this.fn)?.calls.wrapped === this.wrapped;
  }

  /** For a call in a render of another component, when all that have it are committed. */
  private anyHolder(): ScopeStore {
    for (const ref of this.holders) {
      const store = ref.deref();
      if (store) return store;
    }
    return new ScopeStore();
  }

  private recorder(store: ScopeStore): Recorder {
    let known = store.recorders.get(this.wrapped);
    if (!known) store.recorders.set(this.wrapped, (known = new Recorder(store, this.fn, this)));
    return known;
  }
}

/** Whether the props have a function that may be called in the render, also in an object or a list of them (columns). */
function givesFunction(props: unknown): boolean {
  const holds = (value: unknown, depth: number): boolean => {
    if (typeof value === 'function') return true;
    if (depth === 0) return false;
    if (isPlainArray(value)) return holds(value[0], depth - 1);
    // A getter is not run for it: it may read state.
    return (
      isPlainHolder(value) &&
      Object.entries(Object.getOwnPropertyDescriptors(value)).some(
        ([key, descriptor]) => !/^on[A-Z]/.test(key) && holds(descriptor.value, depth - 1),
      )
    );
  };
  return holds(props, 3);
}

/** How many more than those that run may be the ones that a call is for, see `callers`. */
const OTHERS = 50;

/**
 * What components that have not committed yet were given: by function, and by the object that has methods. For each
 * component and hook apart (`type`), so that few others get the same.
 */
interface Unmounted {
  recordings: WeakMap<object, Recording>;
  shown: WeakMap<object, Shown>;
}
const unmounted = new WeakMap<object, Unmounted>();
function unmountedOf({ type }: ScopeStore): Unmounted {
  let known = unmounted.get(type);
  if (!known) unmounted.set(type, (known = { recordings: new WeakMap(), shown: new WeakMap() }));
  return known;
}

/** Not on a server, where the next component to ask may belong to another visitor. */
const onServer = () => SERVER || isServerRenderDispatcher();
const isUnmounted = (store: ScopeStore) => store.commits === 0 && !onServer();

function makeWrapped(store: ScopeStore, key: object): { wrapped: object; recording?: Recording } {
  if (typeof key !== 'function') return { wrapped: new Recorder(store, key) };
  const all = isUnmounted(store) ? unmountedOf(store).recordings : undefined;
  let recording = all?.get(key);
  if (!recording?.stands()) {
    recording?.forget();
    recording = new Recording(key);
    recording.shared = !!all;
    all?.set(key, recording);
  }
  recording.hold(store);
  return { wrapped: recording.wrapped, recording };
}

/**
 * `fn` (or an object that holds a family, see `Recorder`) as this component calls it: it records what it reads when called while
 * the component renders, and is replaced when that changes. Other calls, in
 * handlers or inside a derived or an effect, go straight through.
 */
function tracked(scope: RuneScope, fn: object): { calls: Calls; wrapped: object } {
  const store = scope.store!;
  const render = activeRender.get(store);
  const staged = render?.tracked.get(fn);
  if (staged) return { calls: staged.calls, wrapped: staged.calls.wrapped! };

  const committed = store.calls.get(fn);
  let calls: Calls;
  let recording: Recording | undefined;
  if (!committed || committed.loose || hasOutdated(committed.read)) {
    const prev = committed ? committed.wrapped : null;
    const cached = store.wrappers.get(fn);
    let wrapped: object;
    if (cached && cached.prev === prev && cached.recording?.stands() !== false) {
      ({ wrapped, recording } = cached);
    } else {
      ({ wrapped, recording } = makeWrapped(store, fn));
      store.wrappers.set(fn, { prev, wrapped, recording });
    }
    calls = { read: new Map(), times: 0, wrapped, handle: null };
  } else {
    calls = committed;
    if (render) {
      // A call that React Compiler skips this time still depends on what it read.
      for (const [source, version] of committed.read) render.seen.set(source, version);
    }
  }
  if (render) {
    const repeats = render.repeats?.get(fn);
    if (repeats) {
      carry(repeats);
      for (const [source, version] of repeats.called ?? []) if (!render.seen.has(source)) render.seen.set(source, version);
    }
    render.tracked.set(fn, { calls, times: 0, repeats, recording });
  }
  else store.calls.set(fn, calls);
  return { calls, wrapped: calls.wrapped! };
}

/**
 * For a module function that a component calls. React Compiler would keep its
 * first result for good, so the component gets one that records what it reads
 * and is replaced when that changes.
 */
export function useModuleFunction(scope: RuneScope, value: unknown): DerivedRune<unknown> {
  if (typeof value !== 'function' || !scope.store) return useModuleRune(scope, value);
  const { calls, wrapped } = tracked(scope, value);
  if (calls.handle) return calls.handle;
  const handle = new Handle<unknown>(null, wrapped);
  const render = activeRender.get(scope.store);
  if (render) {
    const entry = render.tracked.get(value)!;
    if (entry.calls === scope.store.calls.get(value)) {
      entry.calls = { ...calls, handle };
    } else {
      calls.handle = handle;
    }
  } else {
    calls.handle = handle;
  }
  return handle;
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
function holdsState(value: object): boolean {
  const known = holding.get(value);
  if (known !== undefined) return known;
  const seen = new Set<object>();
  const holds = visitHolds(value, seen);
  // Only now is `false` known for all of them: an object that was cut short by a
  // cycle that was still open may lead to state through the object that led to it.
  if (!holds) for (const visited of seen) holding.set(visited, false);
  return holds;
}

function visitHolds(value: object, seen: Set<object>): boolean {
  const known = holding.get(value);
  if (known !== undefined) return known;
  if (seen.has(value)) return false;
  seen.add(value);
  const holds = Object.values(Object.getOwnPropertyDescriptors(value)).some(
    (descriptor) =>
      descriptor.get !== undefined ||
      isProxy(descriptor.value) ||
      ((isPlainHolder(descriptor.value) || isPlainArray(descriptor.value)) &&
        visitHolds(descriptor.value, seen)),
  );
  if (holds) holding.set(value, true);
  return holds;
}

/**
 * A copy of `value` with the getters of it, and of the plain objects and arrays
 * in it, read: what render sees of it once frozen.
 */
function expand(value: unknown, done = new Map<object, unknown>(), live?: Set<object>): unknown {
  // With `live`, the state in it stays writable, as a new handle for each version.
  if (live && isProxy(value)) {
    live.add(value as object);
    return new Proxy(value as object, {});
  }
  if (!(isPlainHolder(value) || isPlainArray(value)) || !holdsState(value)) return value;
  if (done.has(value)) return done.get(value);
  const out: Fields = Array.isArray(value) ? ([] as unknown as Fields) : {};
  done.set(value, out);
  for (const key of Object.keys(value)) out[key] = expand((value as Fields)[key], done, live);
  return out;
}

const views = new WeakMap<object, Computed<Fields>>();

/** What render reads of a plain object or array that holds state. */
function viewOf(live: object): Computed<Fields> {
  let view = views.get(live);
  if (!view) views.set(live, (view = renderView(() => expand(live) as Fields)));
  return view;
}

interface LiveView {
  view: Computed<Fields>;
  /** The state in it, as of the last time it was made. */
  held: Set<object>;
}
const liveViews = new WeakMap<object, LiveView>();

/**
 * A copy of a plain array or object that holds state, with the state in it still
 * writable, as `useShown` gives a proxy. Replaced when any of that state changes.
 */
function liveViewOf(live: object): LiveView {
  let known = liveViews.get(live);
  if (!known) {
    const held = new Set<object>();
    const view = computed(() => {
      held.clear();
      const out = expand(live, new Map(), held) as Fields;
      markCopy(out, live);
      // Reading what the state is makes this follow it.
      withSnapshots(() => frozenView(out));
      return out;
    });
    liveViews.set(live, (known = { view, held }));
  }
  return known;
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

const boundMethods = new WeakMap<object, WeakMap<object, object>>();

function bindMethod(target: object, fn: object): object {
  let map = boundMethods.get(target);
  if (!map) boundMethods.set(target, (map = new WeakMap()));
  let bound = map.get(fn);
  if (!bound) map.set(fn, (bound = (fn as (...a: unknown[]) => unknown).bind(target)));
  return bound;
}

function isObjectProtoMethod(key: string, value: unknown): boolean {
  return (
    key === 'constructor' ||
    (Object.prototype.hasOwnProperty.call(Object.prototype, key) &&
      value === (Object.prototype as Fields)[key])
  );
}

function hasFrozenOwnData(target: object): boolean {
  return Reflect.ownKeys(target).some((key) => {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    return !!descriptor && !descriptor.configurable && 'value' in descriptor && !descriptor.writable;
  });
}

function shownFor(
  scope: RuneScope,
  key: object,
  made: unknown[],
  create: () => object,
): Handle<unknown> {
  const store = scope.store!;
  const render = activeRender.get(store);
  const staged = isUnmounted(store) ? unmountedOf(store).shown : store.staged;
  for (const known of [render?.shown.get(key) ?? store.shown.get(key), staged.get(key)]) {
    if (known && known.made.length === made.length && known.made.every((x, i) => x === made[i])) {
      render?.shown.set(key, known);
      return known.handle;
    }
  }
  const handle = new Handle<unknown>(null, create());
  const next: Shown = { handle, made };
  staged.set(key, next);
  if (render) render.shown.set(key, next);
  else store.shown.set(key, next);
  return handle;
}

/**
 * The same properties as `live`: frozen values in render, live ones outside.
 * With `wrap`, methods record what they read when called in render.
 */
export function standIn(
  live: Fields,
  view: Computed<Fields> | null,
  wrap: ((fn: object) => object) | null,
): Fields {
  const wrapAndBind = (target: object, value: object) =>
    bindMethod(target, wrap ? wrap(value) : value);

  if (hasFrozenOwnData(live)) {
    const out: Fields = {};
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(live))) {
      Object.defineProperty(out, key, {
        enumerable: descriptor.enumerable,
        configurable: true,
        get: () => {
          const value =
            snapshotMode() && view && descriptor.enumerable
              ? Reflect.get(view.get(), key)
              : Reflect.get(live, key, live);
          return isMethod(key, value) && !isObjectProtoMethod(key, value)
            ? wrapAndBind(live, value as object)
            : value;
        },
        set: (next) => {
          live[key] = next;
        },
      });
    }
    return markStandIn(out, live);
  }

  return markStandIn(new Proxy(live, {
    get(target, key) {
      if (snapshotMode() && view) {
        const descriptor = Object.getOwnPropertyDescriptor(target, key);
        if (
          descriptor &&
          !('value' in descriptor && typeof key === 'string' && isMethod(key, descriptor.value))
        ) {
          const snap = view.get();
          if (Object.prototype.hasOwnProperty.call(snap, key)) return Reflect.get(snap, key);
        }
      }
      const value = Reflect.get(target, key, target);
      if (typeof key === 'string' && isMethod(key, value) && !isObjectProtoMethod(key, value)) {
        return wrapAndBind(target, value as object);
      }
      return value;
    },
    set(target, key, value) {
      return Reflect.set(target, key, value, target);
    },
  }), live);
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
    const wraps = new Map<object, object>();
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(live))) {
      if ('value' in descriptor && isMethod(key, descriptor.value)) {
        const fn = descriptor.value as object;
        const wrapped = tracked(scope, fn).wrapped;
        wraps.set(fn, wrapped);
        made.push(wrapped);
      }
    }
    return shownFor(scope, live, made, () =>
      standIn(live, getters, (fn) => wraps.get(fn) ?? fn),
    ) as Handle<Fields>;
  }
  if (!getters) return null;
  const version = register(scope, getters);
  return handleFor(scope, getters, version, -1, () => {
    // It records nothing, so all components can have the same one, also a mount that starts over.
    let known = getterStandIns.get(live);
    if (known?.version !== version) getterStandIns.set(live, (known = { version, standIn: standIn(live, getters, null) }));
    return new Handle<Fields>(null, known!.standIn);
  });
}

const getterStandIns = new WeakMap<object, { version: number; standIn: Fields }>();

/**
 * A function with methods as properties, such as a store hook with `getState`: the
 * methods record what they read when called in render, as those of an object do.
 * Null if it has none.
 */
function useFunctionHolder(scope: RuneScope, fn: Function): DerivedRune<unknown> | null {
  const store = scope.store;
  if (!store) return null;
  const holder = fn as unknown as Fields;
  const keys = new Set<string>();
  const wraps = new Map<object, object>();
  const made: unknown[] = [];
  for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(holder))) {
    if (descriptor.enumerable && 'value' in descriptor && isMethod(key, descriptor.value)) {
      const method = descriptor.value as object;
      const wrapped = tracked(scope, method).wrapped;
      keys.add(key);
      wraps.set(method, wrapped);
      made.push(wrapped);
    }
  }
  if (keys.size === 0) return null;
  return shownFor(scope, fn, made, () =>
    new Proxy(fn, {
      get(target, key) {
        const value = Reflect.get(target, key, target);
        if (typeof key === 'string' && keys.has(key)) {
          return bindMethod(target, wraps.get(value as object) ?? (value as object));
        }
        return value;
      },
    }),
  );
}

const NO_DEPS: readonly unknown[] = [];

const sameList = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x, i) => Object.is(x, b[i]));

/** What a factory creates, once for the same `deps`, with its effects, which run while mounted. */
function useMade<T>(create: () => T, deps = NO_DEPS) {
  // `useMemo` may forget, and this may not: what it makes has state in it.
  const [kept] = useState<{ made?: { value: T; start: () => () => void }; deps: readonly unknown[]; objects: number }>(() => ({ deps, objects: 0 }));
  const made = useMemo(
    () => (kept.made && sameList(kept.deps, deps) ? kept.made : deferred(() => outsideRender(create))),
    deps,
  );
  useInsertionEffect(() => {
    if (DEV && kept.made) {
      const fresh = deps.some((dep, i) => !Object.is(dep, kept.deps[i]) && typeof dep === 'object' && dep !== null);
      kept.objects = fresh ? kept.objects + 1 : 0;
      if (kept.objects === 10) {
        console.warn(
          're-runes: useFactory made a new instance in each of the last 10 renders, since an object in its list of ' +
            'values is another one each time. Put what is in the object into the list, such as `[user.id]`, or keep ' +
            'the object with useMemo.',
        );
      }
    }
    kept.made = made;
    kept.deps = deps;
  });
  useStarted(useEffect, made.start, [made]);
  return made;
}

/**
 * One instance per component of what a factory creates, and of its effects. With `deps`, a new one in the render in
 * which one of them changes, as with `useMemo`; the effects of the one before end.
 */
export function useFactory<T>(create: () => T, deps?: readonly unknown[]): T {
  const scope = useRuneScope();
  // In the browser, made as a component's own state is, so that a component without runes may write it
  // while rendering. Not on the server: a factory may make a module's state there on its first call, and
  // the request guard must go on taking that for shared.
  return useShown(scope, useMade(SERVER ? create : () => inComponent(create), deps).value);
}

/**
 * For a resource that changes with a render, such as `rows.of(props.filter)` of a family of `keyed`: while it has no
 * answer yet, `current` is what was shown last, and `previous` is `true`.
 */
export function useKeepPrevious<R extends Pick<Resource<any, any, any>, 'current' | 'loading' | 'error' | 'previous'> | undefined>(resource: R): R {
  const one = resource as Resource<unknown> | undefined;
  const [kept] = useState<{ value?: unknown; from?: Resource<unknown> }>(() => ({}));
  const [, again] = useReducer((count: number) => count + 1, 0);
  const answered = !!one?._answered();
  const waits = !!one && !answered && one.loading && one.error === undefined;
  const value = answered ? one!.current : undefined;
  const before = waits ? kept.value : undefined;
  useInsertionEffect(() => {
    // Nothing is kept of a key that failed, or from before there was no key at all.
    if (!waits) Object.assign(kept, { value, from: answered ? one : undefined });
  });
  useInsertionEffect(() => {
    // What was cleared is gone here too, whichever of the two it was.
    const forget = () => {
      kept.value = undefined;
      again();
    };
    const off = [one, kept.from].map((of) => of?._onClear(forget));
    return () => off.forEach((stop) => stop?.());
  }, [one, answered]);
  return useMemo(() => {
    if (before === undefined) return resource;
    const methods = new Map<PropertyKey, unknown>();
    return new Proxy(resource as object, {
      get(target, key) {
        if (key === 'current') return before;
        if (key === 'previous') return true;
        const of = Reflect.get(target, key, target);
        if (typeof of !== 'function') return of;
        if (!methods.has(key)) methods.set(key, of.bind(target));
        return methods.get(key);
      },
    }) as R;
  }, [resource, before]);
}

/** What a component gets of a store, so that it hears of changes to it. */
function useShown<T>(scope: RuneScope, live: T): T {
  const shown = useShownValue(scope, live);
  return (recorderOf(scope, live)?.stand(shown as object) as T) ?? shown;
}

function useShownValue<T>(scope: RuneScope, live: T): T {
  // State itself only needs a new identity when it changes; reading and writing
  // go through to it.
  const deep = proxyVersion(live);
  if (deep) {
    const version = register(scope, deep);
    // A class instance has its own view, replaced when its fields change.
    if (isInstance(live)) return frozenSnapshot(live);
    return handleFor(scope, deep, version, -1, () => new Proxy(live as object, {})) as T;
  }
  // The items of a plain array are followed as the values of an object are.
  if (isPlainArray(live) && holdsState(live)) {
    const { view, held } = liveViewOf(live);
    const version = register(scope, view);
    // What the render reads of that state is followed by this component.
    for (const item of held) register(scope, proxyVersion(item)!);
    return handleFor(scope, view, version, -1, () => new ArrayHandle(live, view)).get() as T;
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
  if (!DEV || !isRendering()) return;
  throw new Error(
    `re-runes: ${name}() creates state and was called while a component was rendering, which would ` +
      `create new state on every render. Use useFactory(${name}) in the component, or call it at module level.`,
  );
}
