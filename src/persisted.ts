// State kept in `localStorage` or `sessionStorage`: written after each change,
// read again when another tab writes it, and `initial` on the server and while
// hydrating, so that the HTML matches.

import { batch } from './core/graph';
import { isHydrating } from './core/hydration';
import { frozenSnapshot, proxy, reactiveInstance, snapshot, snapshotMode, unview } from './core/proxy';

export interface PersistedOptions<T> {
  /** Where to keep it. Default `'local'`. */
  storage?: 'local' | 'session';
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

// Not `window`, which some servers define. Read each time, for tests.
const onServer = () => typeof document === 'undefined';

const isEnvelope = (data: unknown): data is { version: number; value: unknown } =>
  typeof data === 'object' &&
  data !== null &&
  typeof (data as { version?: unknown }).version === 'number' &&
  'value' in data &&
  Object.keys(data).length === 2;

/**
 * State kept in web storage under `key`. Read and change it through `current`,
 * deeply, as `$state`. Create it at module level, or in a component with
 * `$state(persisted(…))` or `useFactory`.
 */
export class Persisted<T> {
  readonly #key: string;
  readonly #options: PersistedOptions<T>;
  readonly #initial: T;
  /** What the server and hydration show. */
  readonly #fallback: T;
  #value: T;
  /** The stored text the value stands for, so that it is not written back. */
  #text: string | null = null;
  /** The text of `initial` while it stands in for stored text that could not be
   *  read: that text is kept in storage until the value changes. */
  #unread: string | undefined;
  #queued = false;
  /** The fallback was shown in place of the stored value. */
  #stood = false;
  readonly #state;

  constructor(key: string, initial: T, options: PersistedOptions<T> = {}) {
    this.#key = key;
    this.#options = options;
    this.#initial = snapshot(initial);
    this.#fallback = proxy(snapshot(initial));
    this.#value = proxy(snapshot(initial));
    this.#state = reactiveInstance(
      this,
      (update) => {
        const changed = (event: StorageEvent) => {
          // A key of null is `clear()`.
          if (event.storageArea === this.#storage() && (event.key === key || event.key === null)) this.#load();
        };
        window.addEventListener('storage', changed);
        // Another tab may have written while nothing listened.
        const loaded = this.#load();
        if (this.#stood) {
          this.#stood = false;
          if (!loaded) update();
        }
        return () => window.removeEventListener('storage', changed);
      },
      () => this.#schedule(),
    );
    this.#state.hold(this.#value);
    if (!onServer()) this.#load();
  }

  get current(): T {
    this.#state.watch();
    const value = onServer() || isHydrating() ? ((this.#stood = true), this.#fallback) : this.#value;
    return snapshotMode() ? frozenSnapshot(value) : value;
  }

  set current(next: T) {
    this.#replace(proxy(unview(next) as T));
  }

  #storage(): Storage | undefined {
    try {
      return this.#options.storage === 'session' ? window.sessionStorage : window.localStorage;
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
    let text: string | null;
    try {
      text = this.#storage()?.getItem(this.#key) ?? null;
    } catch {
      return false;
    }
    if (text === this.#text) return false;
    this.#text = text;
    let value = text === null ? snapshot(this.#initial) : this.#parse(text);
    this.#unread = undefined;
    if (value === UNREAD) {
      value = snapshot(this.#initial);
      try {
        this.#unread = this.#serialize(value);
      } catch {}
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
        `"${this.#key}" was stored with version ${stored.version}, and there is no migrate to ` +
          `version ${version}; it starts from its initial value. Pass migrate to keep it.`,
      );
    } catch (error) {
      warn(`"${this.#key}" could not be read (${String(error)}); it starts from its initial value.`);
    }
    return UNREAD;
  }

  #serialize(value: T): string {
    const { serialize = JSON.stringify, version } = this.#options;
    return serialize(version === undefined ? value : { version, value });
  }

  #schedule(): void {
    if (this.#queued || onServer()) return;
    this.#queued = true;
    // Once for all the changes made together.
    queueMicrotask(() => {
      this.#queued = false;
      this.#write();
    });
  }

  #write(): void {
    let text: string;
    try {
      text = this.#serialize(snapshot(this.#value));
    } catch (error) {
      warn(`"${this.#key}" could not be stored: serialize failed (${String(error)}).`);
      return;
    }
    if (text === this.#text || text === this.#unread) return;
    try {
      this.#storage()?.setItem(this.#key, text);
      this.#text = text;
      this.#unread = undefined;
    } catch (error) {
      warn(`"${this.#key}" could not be stored (${String(error)}).`);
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
