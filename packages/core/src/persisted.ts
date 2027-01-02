// State kept in `localStorage` or `sessionStorage`: written after each change,
// read again when another tab writes it, and `initial` on the server and while
// hydrating, so that the HTML matches.

import { batch, Computed, currentObserver, untrack } from './graph';
import { navigationApi } from './navigation';
import { isHydrating } from './hydration';
import { frozenSnapshot, proxy, reactiveInstance, snapshot, snapshotMode, unview } from './proxy';
import { onServer } from './server';

/** A storage of the app's own, such as one over a cookie. Each of the three answers at once, not with a promise. */
export interface PersistedStorage {
  /** The text kept under `key`, or `null` when there is none. */
  getItem(key: string): string | null;
  setItem(key: string, text: string): void;
  removeItem(key: string): void;
}

export interface PersistedOptions<T> {
  /**
   * Where to keep it: `'local'` (the default), `'session'`, or a storage of the app's own. That one is given as the same
   * object each time, for two with one key to hear each other, and no other tab is heard.
   */
  storage?: 'local' | 'session' | PersistedStorage;
  /**
   * With `false`, what another tab writes is not taken over: this page keeps its own value until it is loaded again. What
   * is written last is what is stored. Default `true`.
   */
  tabs?: boolean;
  /** Turns what is stored into text. Default `JSON.stringify`. */
  serialize?: (data: unknown) => string;
  /** Turns stored text back. Default `JSON.parse`. */
  deserialize?: (text: string) => unknown;
  /**
   * The version of the stored shape. When given, the value is stored as
   * `{ version, value }`, and a value stored with another version goes through
   * `migrate`; without `migrate` it is dropped for `initial`.
   */
  version?: number;
  /** Turns a value stored with an older version (0 for none) into the current shape. */
  migrate?: (value: unknown, version: number) => T;
}

const isEnvelope = (data: unknown): data is { version: number; value?: unknown } => {
  if (typeof data !== 'object' || data === null) return false;
  if (typeof (data as { version?: unknown }).version !== 'number') return false;
  const keys = Object.keys(data);
  return (keys.length === 2 && 'value' in data) || keys.length === 1;
};

type Group = Set<WeakRef<Persisted<unknown>>>;

/** The live instances of this document by storage and key, so that one that writes can tell the others. */
const live = new WeakMap<PersistedStorage, Map<string, Group>>();

/**
 * State kept in web storage under `key`. Read and change it through `current`,
 * deeply, as `$state`. Create it at module level, or in a component with
 * `$state(persisted(…))` or `useFactory`.
 */
export class Persisted<T> {
  readonly #key: string | (() => string | undefined);
  /** The key that was last read, for state whose key changes. */
  #loaded: string | undefined;
  readonly #options: PersistedOptions<T>;
  readonly #initial: T;
  /** What the server and hydration show. */
  readonly #fallback: T;
  #value: T;
  /** The stored text the value stands for, so that it is not written back. */
  #text: string | null = null;
  /** The text of `initial` while it stands in for stored text that could not be
   *  read: that text is kept in storage until the value changes. */
  #unread: string | null | undefined = undefined;
  #queued = false;
  /** The instances with this storage and key, this one among them. */
  #group: Group | undefined;
  readonly #ref = new WeakRef(this as unknown as Persisted<unknown>);
  /** The fallback was shown in place of the stored value. */
  #stood = false;
  readonly #state;

  // `entryState` passes a function for a key that changes, which the public type leaves out.
  constructor(key: string, initial: T, options: PersistedOptions<T> = {}) {
    this.#key = key;
    this.#options = options;
    this.#initial = snapshot(initial);
    this.#fallback = proxy(snapshot(initial));
    this.#value = proxy(snapshot(initial));
    this.#state = reactiveInstance(
      this,
      (update) => {
        if (onServer()) return;
        const alone = this.#options.tabs === false;
        const changed = (event: StorageEvent) => {
          // A key of null is `clear()`.
          if (event.storageArea === this.#storage() && (event.key === this.#id() || event.key === null)) this.#load();
        };
        // A test that runs as a browser may have no window.
        const view = alone || typeof window === 'undefined' ? undefined : window;
        view?.addEventListener('storage', changed);
        // Another tab may have written while nothing listened.
        const loaded = alone && this.#id() === this.#loaded ? false : this.#load();
        if (this.#stood && !isHydrating()) {
          this.#stood = false;
          if (!loaded) update();
        }
        return () => view?.removeEventListener('storage', changed);
      },
      () => this.#schedule(),
      (update) => {
        if (onServer() || isHydrating() || !this.#stood) return;
        this.#stood = false;
        update();
      },
    );
    this.#state.hold(this.#value);
    if (!onServer()) this.#load();
  }

  get current(): T {
    if (
      !onServer() &&
      !isHydrating() &&
      !snapshotMode() &&
      !(currentObserver() instanceof Computed) &&
      this.#id() !== this.#loaded
    ) {
      this.#load();
    }
    this.#state.watch();
    const value = onServer() || isHydrating() ? ((this.#stood = true), this.#fallback) : this.#value;
    return snapshotMode() ? frozenSnapshot(value) : value;
  }

  set current(next: T) {
    if (!onServer() && this.#id() !== this.#loaded) this.#load();
    this.#replace(proxy(unview(next) as T));
  }

  /** The key to store under now. Undefined: nowhere, so the value is plain state. */
  #id(): string | undefined {
    return typeof this.#key === 'function' ? this.#key() : this.#key;
  }

  /**
   * Reads storage again, for state whose key may have changed. For `entryState` alone. A computed name
   * (a symbol) would make bundlers keep this class where nothing uses it.
   * @internal
   */
  _reload(): void {
    if (onServer()) return;
    this.#load();
  }

  #storage(): PersistedStorage | undefined {
    const { storage } = this.#options;
    if (typeof storage === 'object') return storage;
    try {
      return storage === 'session' ? window.sessionStorage : window.localStorage;
    } catch {
      // Storage can be blocked, e.g. in some private windows and sandboxed frames.
      return undefined;
    }
  }

  #replace(next: T): void {
    const previous = this.#value;
    if (Object.is(previous, next)) return;
    this.#state.check();
    batch(() => {
      this.#state.drop(previous);
      this.#value = next;
      this.#state.hold(next);
      this.#state.changed();
    });
  }

  /** Reads storage. Returns whether the value changed. */
  #load(): boolean {
    const id = this.#id();
    const moved = id !== this.#loaded;
    // A change that is still waiting belongs to the key that it was made under.
    if (moved) this.flush();
    this.#loaded = id;
    if (moved) {
      this.#text = null;
      this.#unread = undefined;
      this.#join(id);
    }
    let text: string | null = null;
    try {
      // With `tabs: false`, the page's own: another tab may have written since.
      const own = moved && this.#options.tabs === false ? this.#peer() : undefined;
      const storage = own || id !== undefined ? this.#storage() : undefined;
      if (id !== undefined) text = storage?.getItem(id) ?? null;
      // Nothing there is storage that was cleared, as on a sign-out: what it held is not for the next one.
      if (own && (text !== null || !storage)) text = own.#text;
    } catch {
      return false;
    }
    if (!moved && text === this.#text) return false;
    this.#text = text;
    let value = text === null ? snapshot(this.#initial) : this.#parse(text);
    this.#unread = undefined;
    if (value === UNREAD || text === null) {
      value = snapshot(this.#initial);
      // Nothing worth storing until the value differs from initial: not
      // for a missing key, and not over text that could not be read.
      try {
        this.#unread = this.#serialize(value);
      } catch {
        // Nothing to compare with: go on and replace.
      }
    }
    this.#replace(proxy(value));
    return true;
  }

  #parse(text: string): T | typeof UNREAD {
    const { deserialize = JSON.parse, version, migrate } = this.#options;
    try {
      const data = deserialize(text);
      if (version === undefined) return data as T;
      const stored = isEnvelope(data) ? data : { version: 0, value: data };
      if (stored.version === version) return stored.value as T;
      if (migrate) return migrate(stored.value, stored.version);
      warn(
        `"${this.#id()}" was stored with version ${stored.version}, and there is no migrate to ` +
          `version ${version}; it starts from its initial value. Pass migrate to keep it.`,
      );
    } catch (error) {
      warn(`"${this.#id()}" could not be read (${String(error)}); it starts from its initial value.`);
    }
    return UNREAD;
  }

  #serialize(value: T): string | null {
    const { serialize = JSON.stringify, version } = this.#options;
    return serialize(version === undefined ? value : { version, value }) ?? null;
  }

  /**
   * Writes a change that is still waiting now, and not once the code that made it has finished: before the page is left,
   * or before other code reads the storage. With no change it writes nothing.
   */
  flush(): void {
    if (!this.#queued) return;
    this.#queued = false;
    this.#write();
  }

  #schedule(): void {
    if (this.#queued || onServer() || this.#id() !== this.#loaded) return;
    this.#queued = true;
    // Once for all the changes made together.
    queueMicrotask(() => this.flush());
  }

  #write(): void {
    // Under the key that the value was read for, which is not always the one now.
    const id = this.#loaded;
    if (id === undefined) return;
    let text: string | null;
    try {
      text = this.#serialize(untrack(() => snapshot(this.#value)));
    } catch (error) {
      warn(`"${this.#id()}" could not be stored: serialize failed (${String(error)}).`);
      return;
    }
    if (text === this.#unread) return;
    try {
      const storage = this.#storage();
      // Already there, unless the storage was emptied (`localStorage.clear()`) since it was written.
      if (text === this.#text && (text === null || !storage || (storage.getItem(id) ?? null) !== null)) return;
      if (text === null) storage?.removeItem(id);
      else storage?.setItem(id, text);
      this.#text = text;
      this.#unread = undefined;
    } catch (error) {
      warn(`"${this.#id()}" could not be stored (${String(error)}).`);
      return;
    }
    this.#tell();
  }

  /** Moves to the group of the storage and key that are read now. */
  #join(id: string | undefined): void {
    const storage = this.#storage();
    if (this.#group) {
      this.#group.delete(this.#ref);
      if (!this.#group.size) live.get(storage!)?.forEach((group, key, groups) => group === this.#group && groups.delete(key));
    }
    this.#group = undefined;
    if (id === undefined || !storage) return;
    let groups = live.get(storage);
    if (!groups) live.set(storage, (groups = new Map()));
    let group = groups.get(id);
    if (!group) groups.set(id, (group = new Set()));
    // Instances that were collected leave with the next one that comes.
    for (const ref of group) if (!ref.deref()) group.delete(ref);
    group.add(this.#ref);
    this.#group = group;
  }

  /** Another one of this page with this storage and key that has no ear for other tabs either. */
  #peer(): Persisted<unknown> | undefined {
    for (const ref of this.#group ?? []) {
      const other = ref.deref();
      if (other && other !== (this as unknown) && other.#options.tabs === false) return other;
    }
    return undefined;
  }

  /** The others with this storage and key hear it, as from a `storage` event. */
  #tell(): void {
    for (const ref of this.#group ?? []) {
      const other = ref.deref();
      if (!other || other === (this as unknown)) continue;
      // What was read from storage is not written back, or two formats would answer each other for ever.
      if (other.#load()) other.#queued = false;
    }
  }
}

const UNREAD = Symbol('unread');

function warn(what: string): void {
  console.warn(`re-runes: persisted state ${what}`);
}

/** State kept in web storage under `key`: `persisted('theme', 'light').current`. */
export function persisted<T>(key: string, initial: T, options?: PersistedOptions<T>): Persisted<T> {
  return new Persisted(key, initial, options);
}


/** The entry state that has to read again when the history entry changes. */
const followed = new Set<WeakRef<Persisted<unknown>>>();
let following = false;

/**
 * State tied to the current history entry, as SvelteKit's snapshots are: kept in
 * `sessionStorage` under the entry's key, so Back, Forward and a reload find it
 * again, and a new entry starts from `initial`. It needs the Navigation API for
 * the key; without it this is plain state that is not kept.
 */
export function entryState<T>(name: string, initial: T): Persisted<T> {
  const entryKey = () => {
    const key = navigationApi()?.currentEntry?.key;
    return key === undefined ? undefined : `re-runes:entry:${key}:${name}`;
  };
  const state = new Persisted<T>(
    entryKey as unknown as string,
    initial,
    { storage: 'session' },
  );
  const api = navigationApi();
  if (api) {
    followed.add(new WeakRef(state as Persisted<unknown>));
    if (!following) {
      following = true;
      // One listener for all, which does not keep an instance that is gone alive.
      // Next.js changes the entry while it commits, where React allows no updates.
      api.addEventListener('currententrychange', () =>
        queueMicrotask(() => {
          for (const ref of followed) {
            const instance = ref.deref();
            if (instance) instance._reload();
            else followed.delete(ref);
          }
        }),
      );
    }
  }
  return state;
}
