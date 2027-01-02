// A small push-pull reactive graph. Writes push "might be stale" marks down to
// effects; values are pulled, and compared by version, only when someone reads.

import { checkWrite, created } from './guard';
import { registerCopy } from './copies';

// Put in by tsup (tsup.config.ts); not there in the sources that the tests run.
declare const __RE_RUNES_VERSION__: string | undefined;
declare const __RE_RUNES_FORMAT__: string | undefined;
declare const process: { env: { NODE_ENV?: string } };
// Here, where `activeObserver` and the other singletons are, so that every entry has it.
if (process.env.NODE_ENV !== 'production') {
  registerCopy(
    '@re-runes/core',
    typeof __RE_RUNES_VERSION__ === 'string' ? __RE_RUNES_VERSION__ : undefined,
    typeof __RE_RUNES_FORMAT__ === 'string' ? __RE_RUNES_FORMAT__ : undefined,
  );
}

export interface Subscriber {
  notify(): void;
}

interface Observer {
  deps: Map<Source<unknown>, number>;
}

let activeObserver: Observer | null = null;
let batchDepth = 0;
let flushing = false;
let epoch = 0; // bumped on every signal write
/** Changes with every signal write: while it is the same, nothing that was up to date is out of date. */
export const currentEpoch = (): number => epoch;
/** The effect that is running, even where `untrack` hides it from `activeObserver`. */
let runningEffect: EffectNode | null = null;
// How often one effect may run in a single flush before we call it a cycle.
const CYCLE_LIMIT = 100;
const queue: Job[] = [];

/** Work that waits for the outermost batch to end. */
interface Job {
  queued: boolean;
  flush(): void;
}

/** The signal handed out for each running effect or derived. */
const controllers = new WeakMap<object, AbortController>();

/** Aborts the signal that `node` handed out, if any. */
export function abort(node: object): void {
  const controller = controllers.get(node);
  if (!controller) return;
  controllers.delete(node);
  // Its listeners must not subscribe whatever is running now.
  untrack(() => controller.abort());
}

/**
 * An `AbortSignal` that aborts when the `$derived` or `$effect` that is running
 * runs again, or when that effect is disposed. An effect's aborts before its
 * cleanup runs.
 */
export function getAbortSignal(): AbortSignal {
  const node = activeObserver;
  if (!node || node instanceof Probe) {
    throw new Error(
      're-runes: getAbortSignal() can only be called while a $derived, $derived.by, $effect or ' +
        '$effect.pre is running, not in a component body, an event handler or after an await. ' +
        'Call it at the top of the function and keep the signal.',
    );
  }
  let controller = controllers.get(node);
  if (!controller) controllers.set(node, (controller = new AbortController()));
  return controller.signal;
}

export abstract class Source<T> {
  /**
   * What a render left for the next commit. A component subscribes to all that it follows at each
   * commit, also to what it is subscribed to already.
   */
  static afterSubscribe: (() => void) | null = null;

  version = 0;
  readonly subs = new Set<Subscriber>();

  abstract get(): T;
  abstract peek(): T;
  /** Brings `version` up to date. */
  refresh(): void {}

  subscribe(sub: Subscriber): void {
    if (!this.subs.has(sub)) this.add(sub);
    Source.afterSubscribe?.();
  }

  private add(sub: Subscriber): void {
    const first = this.subs.size === 0;
    this.subs.add(sub);
    if (first) {
      try {
        this.watched();
      } catch (error) {
        this.subs.delete(sub);
        throw error;
      }
    }
    try {
      this.attached();
    } catch (error) {
      try {
        this.unsubscribe(sub);
      } catch {
        // The first error is the one to report.
      }
      throw error;
    }
  }

  unsubscribe(sub: Subscriber): void {
    if (this.subs.delete(sub) && this.subs.size === 0) this.unwatched();
  }

  protected watched(): void {}
  protected attached(): void {}
  protected unwatched(): void {}

  protected track(): void {
    if (activeObserver && !activeObserver.deps.has(this)) {
      activeObserver.deps.set(this, this.version);
    }
  }
}

export class Signal<T> extends Source<T> {
  constructor(private value: T) {
    super();
  }

  get(): T {
    this.track();
    return this.value;
  }

  peek(): T {
    return this.value;
  }

  protected bumpVersion(): void {
    this.version++;
    epoch++;
  }

  /** Returns `next`, so that a rewritten assignment keeps its value. */
  set(next: T): T {
    checkWrite(this);
    if (!Object.is(this.value, next)) {
      this.value = next;
      this.bumpVersion();
      if (runningEffect) runningEffect.wrote = true;
      batch(() => {
        for (const sub of this.subs) sub.notify();
      });
    }
    return next;
  }
}

/** For how long, in milliseconds, a source that a render asked for waits for its commit. */
const COMMIT_WAIT = 10_000;
const sweepAt = new WeakMap<object, number>();

/** A source for one key of `all`, which holds it while something listens. */
export class KeySource extends Signal<number> {
  private askedAt = 0;

  constructor() {
    super(0);
  }

  /**
   * A render asked for it, and listens once it is committed. A render that is thrown away never does, so now and then
   * those that waited for long are dropped. A render that comes later still then finds another source, and runs again.
   */
  asked(all: ReadonlyMap<unknown, Signal<number>>): this {
    const now = Date.now();
    this.askedAt = now;
    if (all.size > (sweepAt.get(all) ?? 100)) {
      for (const one of all.values()) {
        if (one instanceof KeySource && one.subs.size === 0 && now - one.askedAt > COMMIT_WAIT) one.unwatched();
      }
      sweepAt.set(all, all.size * 2 + 100);
    }
    return this;
  }
}

/**
 * A version that runs `start` while anything listens to it, for a value from
 * outside the graph, such as the browser's. `start` returns how to stop.
 */
export class WatchedSignal extends Signal<number> {
  private stop: Cleanup | void = undefined;

  constructor(
    private readonly start: () => Cleanup | void,
    private readonly onAttach?: () => void,
  ) {
    super(0);
  }

  bump(): void {
    this.set(this.peek() + 1);
  }

  protected override watched(): void {
    this.stop = untrack(this.start);
  }

  protected override attached(): void {
    if (this.onAttach) untrack(this.onAttach);
  }

  protected override unwatched(): void {
    const stop = this.stop;
    this.stop = undefined;
    try {
      if (stop) untrack(stop);
    } finally {
      // Nobody heard of changes meanwhile, so whoever reads next must read again.
      this.bump();
    }
  }
}

function depsChanged(observer: Observer): boolean {
  // In read order, stopping at the first change, so that a dependency that is
  // no longer reachable is not recomputed.
  for (const [dep, seen] of observer.deps) {
    dep.refresh();
    if (dep.version !== seen) return true;
  }
  return false;
}

/** Unsubscribes sub from every one of deps, even if some stop throws; then throws the first error. */
function unsubscribeAll(deps: Iterable<Source<unknown>>, sub: Subscriber): void {
  let failure: { error: unknown } | null = null;
  for (const dep of deps) {
    try {
      dep.unsubscribe(sub);
    } catch (error) {
      failure ??= { error };
    }
  }
  if (failure) throw failure.error;
}

function resubscribe(
  sub: Subscriber,
  before: Map<Source<unknown>, number>,
  after: Map<Source<unknown>, number>,
): void {
  let failure: { error: unknown } | null = null;
  for (const dep of after.keys()) {
    try {
      dep.subscribe(sub);
    } catch (error) {
      // Not subscribed after all, so it is not a dependency to check or to unsubscribe from.
      after.delete(dep);
      failure ??= { error };
    }
  }
  try {
    unsubscribeAll(
      [...before.keys()].filter((dep) => !after.has(dep)),
      sub,
    );
  } catch (error) {
    failure ??= { error };
  }
  if (failure) throw failure.error;
}

const PROD_SUSPENSE_ERROR = /^Minified React error #(460|474|542)\b/;

function isSuspenseError(error: unknown): boolean {
  if (error === null || (typeof error !== 'object' && typeof error !== 'function')) return false;
  if (typeof (error as { then?: unknown }).then === 'function') return true;
  const message = (error as { message?: unknown }).message;
  return (
    typeof message === 'string' &&
    (message.startsWith('Suspense Exception:') || PROD_SUSPENSE_ERROR.test(message))
  );
}

export class Computed<T> extends Source<T> implements Observer, Subscriber {
  deps = new Map<Source<unknown>, number>();
  private value!: T;
  private failure: { error: unknown } | null = null;
  private initialized = false;
  private running = false;
  private stale = true;
  private checkedAt = -1;
  private notifiedAt = -1;
  /** What it holds was given by `set`, and no dependency has changed since. */
  assigned = false;

  constructor(private readonly fn: () => T) {
    super();
  }

  get(): T {
    this.refresh();
    this.track();
    if (this.failure) throw this.failure.error;
    return this.value;
  }

  peek(): T {
    return untrack(() => this.get());
  }

  /** An assigned `$derived`: `next` stands until a dependency changes. */
  set(next: T): T {
    checkWrite(this);
    // Up to date first, so that only a later change of a dependency replaces it.
    this.refresh();
    if (!this.failure && Object.is(this.value, next)) return next;
    this.value = next;
    this.assigned = true;
    this.failure = null;
    this.version++;
    epoch++;
    if (runningEffect) runningEffect.wrote = true;
    batch(() => {
      for (const sub of this.subs) sub.notify();
    });
    return next;
  }

  notify(): void {
    // Once per write, however many paths lead here.
    if (this.notifiedAt === epoch) return;
    this.notifiedAt = epoch;
    this.stale = true;
    for (const sub of this.subs) sub.notify();
  }

  override refresh(): void {
    if (this.running) {
      throw new Error(
        're-runes: a $derived value depends on itself. It cannot read its own value: keep a value ' +
          'that builds on the previous one in $state.',
      );
    }
    if (this.initialized) {
      if (this.checkedAt === epoch) return;
      // While subscribed, a write would have marked us.
      if (this.subs.size > 0 && !this.stale) return;
    }
    const startedAt = epoch;
    if (!this.initialized || depsChanged(this)) this.recompute();
    this.checkedAt = startedAt;
    this.stale = startedAt !== epoch;
  }

  private recompute(): void {
    const before = this.deps;
    const previousObserver = activeObserver;
    this.deps = new Map();
    this.assigned = false;
    abort(this);
    activeObserver = this;
    this.running = true;
    let suspended = false;
    try {
      const next = this.fn();
      if (!this.initialized || this.failure || !Object.is(this.value, next)) {
        this.value = next;
        this.failure = null;
        this.version++;
      }
    } catch (error) {
      if (isSuspenseError(error)) {
        suspended = true;
        this.deps = before;
        this.initialized = false;
        throw error;
      }
      this.failure = { error };
      this.version++;
    } finally {
      if (!suspended) this.initialized = true;
      this.running = false;
      activeObserver = previousObserver;
      if (!suspended && this.subs.size > 0) resubscribe(this, before, this.deps);
    }
  }

  // Only a computed that somebody listens to subscribes to its dependencies, so
  // an abandoned one can be garbage collected.
  protected override watched(): void {
    this.stale = true;
    const done: Source<unknown>[] = [];
    try {
      for (const dep of this.deps.keys()) {
        dep.subscribe(this);
        done.push(dep);
      }
    } catch (error) {
      try {
        unsubscribeAll(done, this);
      } catch {
        // The first error is the one to report.
      }
      throw error;
    }
  }

  protected override unwatched(): void {
    unsubscribeAll(this.deps.keys(), this);
  }
}

export type Cleanup = () => void;
export type EffectFn = () => void | Cleanup;
/** Decides when an effect re-runs. Must call `run` (late calls are harmless). */
export type Scheduler = (run: () => void) => void;

class EffectNode implements Observer, Subscriber, Job {
  deps = new Map<Source<unknown>, number>();
  private cleanup: Cleanup | null = null;
  queued = false;
  /** Whether its latest run changed a signal: only such an effect can be what keeps a cycle going. */
  wrote = false;
  disposed = false;
  private ran = false;
  private running = false;

  constructor(
    private fn: EffectFn,
    private scheduler?: Scheduler,
  ) {}

  notify(): void {
    if (!this.disposed) enqueue(this);
  }

  flush(): void {
    this.queued = false;
    if (this.disposed) return;
    if (this.scheduler) this.scheduler(this.run);
    else this.run();
  }

  run = (): void => {
    if (this.disposed || this.running) return;
    if (this.ran && !depsChanged(this)) return;
    this.ran = true;

    batch(() => {
      // A write by the cleanup counts too, as does one made where `untrack` hides us.
      const outer = runningEffect;
      runningEffect = this;
      this.wrote = false;
      try {
        abort(this);
        this.runCleanup();
        if (this.disposed) return;

        const before = this.deps;
        const previousObserver = activeObserver;
        this.deps = new Map();
        activeObserver = this;
        this.running = true;
        try {
          const result = this.fn();
          this.cleanup = typeof result === 'function' ? result : null;
        } finally {
          this.running = false;
          activeObserver = previousObserver;
          if (this.disposed) {
            try {
              unsubscribeAll(before.keys(), this);
            } finally {
              this.deps.clear();
              this.runCleanup();
            }
          } else {
            resubscribe(this, before, this.deps);
            // The effect may have written something it had just read.
            if (depsChanged(this)) this.notify();
          }
        }
      } finally {
        // What a child effect wrote, the effect that made it keeps going with.
        if (outer && this.wrote) outer.wrote = true;
        runningEffect = outer;
      }
    });
  };

  dispose = (): void => {
    if (this.disposed) return;
    this.disposed = true;
    abort(this);
    let failure: { error: unknown } | null = null;
    try {
      unsubscribeAll(this.deps.keys(), this);
    } catch (error) {
      failure = { error };
    }
    // Whoever keeps the dispose function must not keep what the effect used.
    this.deps.clear();
    this.fn = () => {};
    this.scheduler = undefined;
    if (!this.running) {
      try {
        batch(() => this.runCleanup());
      } catch (error) {
        failure ??= { error };
      }
    }
    if (failure) throw failure.error;
  };

  private runCleanup(): void {
    const cleanup = this.cleanup;
    this.cleanup = null;
    if (!cleanup) return;
    try {
      untrack(cleanup);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }
}

function flush(): void {
  if (flushing) return;
  flushing = true;
  let failure: { error: unknown } | null = null;
  const runs = new Map<Job, number>();
  try {
    // The queue can grow while we walk it.
    for (let i = 0; i < queue.length; i++) {
      const node = queue[i]!;
      if (node instanceof EffectNode && node.disposed) {
        node.queued = false;
        continue;
      }
      const count = (runs.get(node) ?? 0) + 1;
      runs.set(node, count);
      try {
        // Only an effect that changes state can keep a cycle going; one that only reads runs
        // as often as the writer does, and must still hear of the last change. Other jobs
        // just hear about changes.
        if (count > CYCLE_LIMIT && node instanceof EffectNode && node.wrote) {
          node.queued = false;
          node.dispose();
          throw new Error(
            're-runes: effect cycle detected. An effect keeps changing state that it also reads; ' +
              'compute the value with $derived, or read it inside untrack.',
          );
        }
        node.flush();
      } catch (error) {
        failure ??= { error };
      }
    }
  } finally {
    queue.length = 0;
    flushing = false;
  }
  if (failure) throw failure.error;
}

export function signal<T>(value: T): Signal<T> {
  return new Signal(value);
}

export function computed<T>(fn: () => T): Computed<T> {
  const derived = new Computed(fn);
  created(derived);
  return derived;
}

/** Runs `fn` now and again when what it read changes. Returns `dispose`. */
export function effect(fn: EffectFn, scheduler?: Scheduler): Cleanup {
  const node = new EffectNode(fn, scheduler);
  // The batch holds other effects back, so only this one's own failure lands here.
  batch(() => {
    try {
      node.run();
    } catch (error) {
      // The caller gets no dispose function, so we must not stay subscribed.
      node.dispose();
      throw error;
    }
  });
  return node.dispose;
}

/** Calls `job.flush()` when the outermost batch ends, or now if none is running. */
export function enqueue(job: Job): void {
  if (job.queued) return;
  job.queued = true;
  queue.push(job);
  if (batchDepth === 0) flush();
}

let renderWaiting = (): void => {};

/** Lets a framework say how the readers that it renders in a later task are rendered in this one. */
export function setRenderWaiting(render: () => void): void {
  renderWaiting = render;
}

/** For what looks, in a microtask, whether a reader is still there. */
export function renderWaitingReaders(): void {
  renderWaiting();
}

/** Holds back effects until `fn` returns. */
export function batch<T>(fn: () => T): T {
  batchDepth++;
  try {
    return fn();
  } finally {
    if (--batchDepth === 0) flush();
  }
}

export function untrack<T>(fn: () => T): T {
  const previousObserver = activeObserver;
  activeObserver = null;
  try {
    return fn();
  } finally {
    activeObserver = previousObserver;
  }
}

/** An observer that only records what is read: nothing is subscribed to. */
class Probe implements Observer {
  deps = new Map<Source<unknown>, number>();
}

/**
 * Runs `fn` with nothing following what it reads, and says whether it read state. `changed`
 * looks, each time that it is called, whether any of it has changed since.
 */
export function probe<T>(fn: () => T): { value: T; read: boolean; changed: () => boolean } {
  const previousObserver = activeObserver;
  const node = new Probe();
  activeObserver = node;
  try {
    const value = fn();
    return { value, read: node.deps.size > 0, changed: () => depsChanged(node) };
  } finally {
    activeObserver = previousObserver;
  }
}

export function isTracking(): boolean {
  return activeObserver !== null;
}

/** Whether what is running has read `source` already. */
export function hasRead(source: Source<unknown>): boolean {
  return activeObserver?.deps.has(source) ?? false;
}

/** The computed or effect that is running, if any. */
export function currentObserver(): object | null {
  return activeObserver;
}
