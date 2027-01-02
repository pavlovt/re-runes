// Reactive versions of built-ins, as in `svelte/reactivity`. Each one is state in
// the way an instance of a class with rune fields is: a component hears of any
// change to it, and effects and deriveds of the parts that they read.

import { batch, isTracking, KeySource, signal, Signal } from './graph';
import { ASKED, COPY, frozenSnapshot, reactiveInstance, snapshotMode, stateOf, unview } from './proxy';
/** What code sees of a value that is held: a snapshot of state, during render. */
const shown = <T>(value: T): T => (snapshotMode() ? frozenSnapshot(value) : value);

function* each<T, R>(items: Iterable<T>, change: (item: T) => R): Generator<R> {
  for (const item of items) yield change(item);
}

function bump(s: Signal<number> | undefined): void {
  s?.set(s.peek() + 1);
}

class KeySignal<K> extends KeySource {
  constructor(
    private readonly keys: Map<K, KeySource>,
    private readonly key: K,
  ) {
    super();
  }

  protected override unwatched(): void {
    if (this.keys.get(this.key) === this) this.keys.delete(this.key);
    this.bumpVersion();
  }
}

/** A signal for each key that something tracked has asked about. */
class Keys<K> {
  private readonly signals = new Map<K, KeySource>();

  track(key: K): void {
    if (isTracking()) this.of(key).get();
  }

  /** For a render that reads `key`. */
  ask(key: K): Signal<number> {
    return this.of(key).asked(this.signals);
  }

  private of(key: K): KeySource {
    let s = this.signals.get(key);
    if (!s) this.signals.set(key, (s = new KeySignal(this.signals, key)));
    return s;
  }

  bump(key: K): void {
    bump(this.signals.get(key));
  }

  /**
   * For a key that was removed: tells those that read it, which then ask again,
   * and keeps nothing, so that keys which come and go do not pile up.
   */
  forget(key: K): void {
    this.bump(key);
    this.signals.delete(key);
  }
}

type Native = Record<PropertyKey, (...args: unknown[]) => unknown>;

/** Also found where an environment has put a subclass in place of the built-in. */
function descriptorOf(prototype: object | null, key: string): PropertyDescriptor | undefined {
  for (let p = prototype; p; p = Object.getPrototypeOf(p) as object | null) {
    const found = Object.getOwnPropertyDescriptor(p, key);
    if (found) return found;
  }
  return undefined;
}

export class ReactiveMap<K, V> extends Map<K, V> {
  readonly #state = reactiveInstance(this);
  readonly #keys = new Keys<K>();
  /** Changes when a key is added or removed. */
  readonly #members = signal(0);

  /**
   * `Map.prototype.getOrInsert`, on every engine, also one whose `Map` has none: the value of `key`,
   * which is set to `value` first when the key is new. Through `has`, `set` and `get`, so that it is
   * followed and guarded as they are (the engine's own would not go through `set`).
   */
  getOrInsert(key: K, value: V): V {
    if (!this.has(key)) this.set(key, value);
    return this.get(key) as V;
  }

  /** As `getOrInsert`, with a function that makes the value, called only for a new key. */
  getOrInsertComputed(key: K, make: (key: K) => V): V {
    if (!this.has(key)) this.set(key, make(key));
    return this.get(key) as V;
  }

  constructor(entries?: Iterable<readonly [K, V]> | null) {
    super();
    for (const [key, value] of entries ?? []) {
      const held = unview(value) as V;
      const k = stateOf(key) as K;
      if (!super.has(k)) this.#state.hold(k);
      super.set(k, held);
      this.#state.hold(held);
    }
  }

  override get size(): number {
    this.#members.get();
    return super.size;
  }

  override has(key: K): boolean {
    const held = stateOf(key) as K;
    this.#keys.track(held);
    return super.has(held);
  }

  override get(key: K): V | undefined {
    const held = stateOf(key) as K;
    this.#keys.track(held);
    return shown(super.get(held));
  }

  override set(key: K, value: V): this {
    const k = stateOf(key) as K;
    const next = unview(value) as V;
    const had = super.has(k);
    const previous = super.get(k);
    if (had && Object.is(previous, next)) return this;
    this.#state.check();
    batch(() => {
      super.set(k, next);
      if (had) this.#state.drop(previous);
      else {
        this.#state.hold(k);
        bump(this.#members);
      }
      this.#state.hold(next);
      this.#keys.bump(k);
      this.#state.changed();
    });
    return this;
  }

  override delete(key: K): boolean {
    const held = stateOf(key) as K;
    if (!super.has(held)) return false;
    this.#state.check();
    batch(() => {
      this.#state.drop(super.get(held));
      super.delete(held);
      this.#state.drop(held);
      this.#keys.forget(held);
      bump(this.#members);
      this.#state.changed();
    });
    return true;
  }

  override clear(): void {
    if (super.size === 0) return;
    this.#state.check();
    batch(() => {
      const removed = [...super.entries()];
      super.clear();
      for (const [key, value] of removed) {
        this.#state.drop(key);
        this.#state.drop(value);
        this.#keys.forget(key);
      }
      bump(this.#members);
      this.#state.changed();
    });
  }

  override keys(): MapIterator<K> {
    // In a render a key is shown as a value is, so that a change inside it is seen.
    if (snapshotMode()) {
      this.#state.watch();
      return each(super.keys(), shown) as MapIterator<K>;
    }
    this.#members.get();
    return super.keys();
  }

  override values(): MapIterator<V> {
    this.#state.watch();
    return each(super.values(), shown) as MapIterator<V>;
  }

  override entries(): MapIterator<[K, V]> {
    this.#state.watch();
    return each(super.entries(), ([k, v]): [K, V] => [shown(k), shown(v)]) as MapIterator<[K, V]>;
  }

  override [Symbol.iterator](): MapIterator<[K, V]> {
    return this.entries();
  }

  override forEach(fn: (value: V, key: K, map: Map<K, V>) => void, thisArg?: unknown): void {
    this.#state.watch();
    super.forEach((value, key) => fn.call(thisArg, shown(value), shown(key), this));
  }

  [ASKED](keys: readonly unknown[], size: boolean): [Signal<number>, unknown][] | null {
    if (this.constructor !== ReactiveMap) return null;
    const found = keys.map((key): [Signal<number>, unknown] => {
      const held = stateOf(key) as K;
      return [this.#keys.ask(held), super.get(held)];
    });
    return size ? [...found, [this.#members, undefined]] : found;
  }

  [COPY](visit: (value: unknown) => unknown, keep: (copy: object) => void): Map<unknown, unknown> {
    const out = new Map<unknown, unknown>();
    keep(out);
    super.forEach((value, key) => out.set(visit(key), visit(value)));
    return out;
  }
}

export class ReactiveSet<T> extends Set<T> {
  readonly #state = reactiveInstance(this);
  readonly #keys = new Keys<T>();
  readonly #members = signal(0);

  static {
    // These read the set without going through its methods.
    const native = Set.prototype as unknown as Native;
    for (const name of [
      'difference',
      'intersection',
      'isDisjointFrom',
      'isSubsetOf',
      'isSupersetOf',
      'symmetricDifference',
      'union',
    ]) {
      const method = native[name];
      if (!method) continue;
      Object.defineProperty(this.prototype, name, {
        configurable: true,
        writable: true,
        value(this: ReactiveSet<unknown>, ...args: unknown[]) {
          this.#state.watch();
          if (!snapshotMode()) return method.apply(this, args);
          const result = method.apply(new Set(this.values()), args);
          if (!(result instanceof Set)) return result;
          const out = new Set<unknown>();
          for (const item of result) out.add(shown(item));
          return out;
        },
      });
    }
  }

  constructor(values?: Iterable<T> | null) {
    super();
    for (const value of values ?? []) {
      const held = stateOf(value) as T;
      super.add(held);
      this.#state.hold(held);
    }
  }

  override get size(): number {
    this.#members.get();
    return super.size;
  }

  override has(value: T): boolean {
    const held = stateOf(value) as T;
    this.#keys.track(held);
    return super.has(held);
  }

  override add(value: T): this {
    const held = stateOf(value) as T;
    if (super.has(held)) return this;
    this.#state.check();
    batch(() => {
      super.add(held);
      this.#state.hold(held);
      this.#keys.bump(held);
      bump(this.#members);
      this.#state.changed();
    });
    return this;
  }

  override delete(value: T): boolean {
    const held = stateOf(value) as T;
    if (!super.has(held)) return false;
    this.#state.check();
    batch(() => {
      super.delete(held);
      this.#state.drop(held);
      this.#keys.forget(held);
      bump(this.#members);
      this.#state.changed();
    });
    return true;
  }

  override clear(): void {
    if (super.size === 0) return;
    this.#state.check();
    batch(() => {
      const removed = [...super.values()];
      super.clear();
      for (const value of removed) {
        this.#state.drop(value);
        this.#keys.forget(value);
      }
      bump(this.#members);
      this.#state.changed();
    });
  }

  override values(): SetIterator<T> {
    this.#state.watch();
    return each(super.values(), shown) as SetIterator<T>;
  }

  override keys(): SetIterator<T> {
    return this.values();
  }

  override entries(): SetIterator<[T, T]> {
    return each(this.values(), (v): [T, T] => [v, v]) as SetIterator<[T, T]>;
  }

  override [Symbol.iterator](): SetIterator<T> {
    return this.values();
  }

  override forEach(fn: (value: T, again: T, set: Set<T>) => void, thisArg?: unknown): void {
    this.#state.watch();
    super.forEach((value) => {
      const seen = shown(value);
      fn.call(thisArg, seen, seen, this);
    });
  }

  [ASKED](keys: readonly unknown[], size: boolean): [Signal<number>, unknown][] | null {
    if (this.constructor !== ReactiveSet) return null;
    const found = keys.map((key): [Signal<number>, unknown] => [this.#keys.ask(stateOf(key) as T), undefined]);
    return size ? [...found, [this.#members, undefined]] : found;
  }

  [COPY](visit: (value: unknown) => unknown, keep: (copy: object) => void): Set<unknown> {
    const out = new Set<unknown>();
    keep(out);
    super.forEach((value) => out.add(visit(value)));
    return out;
  }
}

export class ReactiveDate extends Date {
  readonly #state = reactiveInstance(this);

  static {
    const native = Date.prototype as unknown as Native;
    const time = Date.prototype.getTime;
    for (const key of [...Object.getOwnPropertyNames(native), Symbol.toPrimitive]) {
      if (key === 'constructor') continue;
      const method = native[key as string]!;
      const writes = typeof key === 'string' && key.startsWith('set');
      Object.defineProperty(this.prototype, key, {
        configurable: true,
        writable: true,
        value(this: ReactiveDate, ...args: unknown[]) {
          if (!writes) {
            this.#state.watch();
            return method.apply(this, args);
          }
          this.#state.check();
          const before = time.call(this);
          const result = method.apply(this, args);
          if (!Object.is(time.call(this), before)) batch(() => this.#state.changed());
          return result;
        },
      });
    }
    // Libraries copy a date with `new date.constructor(+date)`, also while rendering.
    // A copy is not state, so a date that has been made says that it is a Date.
    Object.defineProperty(this.prototype, 'constructor', {
      configurable: true,
      get(this: object) {
        return #state in this ? Date : ReactiveDate;
      },
    });
  }

  [COPY](_visit: unknown, keep: (copy: object) => void): Date {
    const out = new Date(Date.prototype.getTime.call(this));
    keep(out);
    return out;
  }
}

// The two calls of `ReactiveURL` on its parameters: symbols keep them out of the public API.
const ATTACH: unique symbol = /* @__PURE__ */ Symbol('attach');
const FOLLOW: unique symbol = /* @__PURE__ */ Symbol('follow');

export class ReactiveURLSearchParams extends URLSearchParams {
  readonly #state = reactiveInstance(this);
  /** Writes these back to the URL they are part of. */
  #write: (() => void) | null = null;

  /** Makes them the query of a URL, which `write` updates. */
  [ATTACH](write: () => void): void {
    this.#write = write;
  }

  /** Takes the new query of that URL, without writing it back. */
  [FOLLOW](search: string): void {
    const native = URLSearchParams.prototype;
    const next = new URLSearchParams(search);
    if (next.toString() === native.toString.call(this)) return;
    const old: string[] = [];
    native.forEach.call(this, (_value, key) => void old.push(key));
    for (const key of old) native.delete.call(this, key);
    next.forEach((value, key) => native.append.call(this, key, value));
    this.#state.changed();
  }

  #change(change: () => void): void {
    this.#state.check();
    const before = super.toString();
    change();
    if (super.toString() === before) return;
    batch(() => {
      this.#write?.();
      this.#state.changed();
    });
  }

  override append(name: string, value: string): void {
    this.#change(() => super.append(name, value));
  }

  override delete(name: string, value?: string): void {
    this.#change(() =>
      value === undefined ? super.delete(name) : super.delete(name, value),
    );
  }

  override set(name: string, value: string): void {
    this.#change(() => super.set(name, value));
  }

  override sort(): void {
    this.#change(() => super.sort());
  }

  override get size(): number {
    this.#state.watch();
    return super.size;
  }

  override get(name: string): string | null {
    this.#state.watch();
    return super.get(name);
  }

  override getAll(name: string): string[] {
    this.#state.watch();
    return super.getAll(name);
  }

  override has(name: string, value?: string): boolean {
    this.#state.watch();
    return value === undefined ? super.has(name) : super.has(name, value);
  }

  override toString(): string {
    this.#state.watch();
    return super.toString();
  }

  override entries(): ReturnType<URLSearchParams['entries']> {
    this.#state.watch();
    return super.entries();
  }

  override keys(): ReturnType<URLSearchParams['keys']> {
    this.#state.watch();
    return super.keys();
  }

  override values(): ReturnType<URLSearchParams['values']> {
    this.#state.watch();
    return super.values();
  }

  override [Symbol.iterator](): ReturnType<URLSearchParams['entries']> {
    return this.entries();
  }

  override forEach(
    fn: (value: string, key: string, parent: URLSearchParams) => void,
    thisArg?: unknown,
  ): void {
    this.#state.watch();
    super.forEach((value, key) => fn.call(thisArg, value, key, this));
  }

  [COPY](_visit: unknown, keep: (copy: object) => void): URLSearchParams {
    const out = new URLSearchParams(super.toString());
    keep(out);
    return out;
  }
}

export class ReactiveURL extends URL {
  readonly #state = reactiveInstance(this);
  readonly #params = new ReactiveURLSearchParams(super.search);

  static {
    for (const key of [
      'hash',
      'host',
      'hostname',
      'href',
      'origin',
      'password',
      'pathname',
      'port',
      'protocol',
      'search',
      'username',
    ]) {
      const native = descriptorOf(URL.prototype, key);
      if (!native) continue;
      Object.defineProperty(this.prototype, key, {
        configurable: true,
        enumerable: true,
        get(this: ReactiveURL) {
          this.#state.watch();
          return native.get!.call(this);
        },
        set:
          native.set &&
          function (this: ReactiveURL, value: unknown) {
            this.#change(() => native.set!.call(this, value));
          },
      });
    }
  }

  constructor(url: string | URL, base?: string | URL) {
    super(url, base);
    // A change of the parameters is a change of the URL.
    this.#state.hold(this.#params);
    this.#params[ATTACH](() => {
      super.search = URLSearchParams.prototype.toString.call(this.#params);
    });
  }

  #change(change: () => void): void {
    this.#state.check();
    const before = super.href;
    change();
    if (super.href === before) return;
    batch(() => {
      this.#params[FOLLOW](super.search);
      this.#state.changed();
    });
  }

  override get searchParams(): ReactiveURLSearchParams {
    // Always the same object, which is heard of by itself.
    return shown(this.#params);
  }

  override toString(): string {
    this.#state.watch();
    return super.href;
  }

  override toJSON(): string {
    return this.toString();
  }
}

export { createSubscriber, MediaQuery, ReactiveValue } from './subscriber';
export { entryState, Persisted, persisted, type PersistedOptions, type PersistedStorage } from './persisted';
export { ResourceGroup, resourceGroup, type ResourceGroupOptions, type ResourceGroupWrite, type ResourceWrite } from './resource-group';
export { SearchParam, searchParam, type SearchParamOptions } from './search-params';
export { bindResource, bindWith, type BoundResource, type ResourceClient } from './resource-client';
export { keyed, keyedWith, type Keyed, type KeyedOptions } from './keyed';
export {
  bindPages,
  bindPagesWith,
  Pages,
  pages,
  type BoundPages,
  type PageContext,
  type PagesOptions,
} from './resource-pages';
export { fetchClient, HttpError, type FetchCall, type FetchClientOptions } from './fetch-client';
export {
  Resource,
  resource,
  type ResourceContext,
  type ResourceDehydrated,
  type ResourceLoadOptions,
  type ResourceIdle,
  type ResourceOptions,
} from './resource';
