// `resource`: server data as state. A fetch that follows state, with `loading`
// and `error` beside the data, and a cache of what each source value gave. It
// runs while something reads it and aborts the request that is running when the
// source changes or the last reader goes.

import { type Cleanup, batch, effect, probe, renderWaitingReaders, untrack } from './graph';
import { isHydrating } from './hydration';
import { reactiveInstance, snapshot } from './proxy';
import { readHook, setReadHook } from './render-mode';
import { COUNT, ResourceGroup, type ResourceWrite, lastWrite, nextWrite } from './resource-group';
import { onServer } from './server';

// Replaced by the bundler, as in React.
declare const process: { env: { NODE_ENV?: string } };
const DEV = process.env.NODE_ENV !== 'production';

/** What the fetcher is given besides the source. */
export interface ResourceContext {
  /** Aborts when the source changes or the last reader goes. Pass it to `fetch`. */
  signal: AbortSignal;
}

export interface ResourceOptions<T> {
  /**
   * `current` before the first answer, for a source value that has no cached
   * answer, and on the server and while hydrating. It also counts as the answer
   * for the first source value, as fresh as a new one, so that data that the server
   * gave is not fetched again within `staleTime`. `dehydrate()` does not carry it: it
   * is not an answer of the server.
   */
  initial?: T;
  /**
   * For how long, in milliseconds, an answer is shown without fetching again when
   * its source value is read again (a new reader, going back to an earlier source).
   * Default `0`: it is shown, and fetched again behind it. `Infinity` never fetches
   * again unless `refetch` or `invalidate` says so.
   */
  staleTime?: number;
  /** How many source values are kept; the least recently used go first. Default `50`. */
  max?: number;
  /**
   * While a new source value has no cached answer, keep showing the data of the
   * previous one instead of `initial`. Default `false`: never show data that
   * belongs to another source value.
   */
  keepPrevious?: boolean;
  /**
   * Fetch again, if the answer is stale, when the tab is shown again or the network
   * returns. Listened to only while something reads the resource. Default `false`.
   */
  refetchOnFocus?: boolean;
  /**
   * Fetch again, if the answer is stale, when the network returns, and not when the tab is shown
   * again. Listened to only while something reads the resource. Default: what `refetchOnFocus` is.
   */
  refetchOnReconnect?: boolean;
  /**
   * Fetches again every so many milliseconds while something reads the resource, whatever `staleTime` is: one timer,
   * however many readers there are. Nothing is asked for while a request still runs, or while the tab is hidden: it
   * is then asked for once when the tab is shown again. Default: none.
   */
  refetchInterval?: number;
  /**
   * Asks only while this gives `true`, such as while the page that shows the data is open. It is
   * followed like the source. While it gives `false` no request is made, by `refetch` and `load`
   * neither, the one that runs is aborted and `loading` is `false`; the answer that is kept
   * shows, and `set`, `update`, `invalidate` and `clear` act on it as ever. When it turns `true`,
   * a stale answer is fetched again, as for a first reader.
   */
  when?: () => boolean;
  /** Names the resource in error messages. Default: the name of the source function. */
  name?: string;
  /** What it is invalidated and cleared with: groups that `resourceGroup()` made. */
  groups?: readonly ResourceGroup[];
  /**
   * Runs while something reads the resource, with the resource, and returns what ends it: the place
   * to listen to what says that its answers are old, such as the cache of an HTTP client, a
   * WebSocket or a `BroadcastChannel`, and to call `invalidate()`, `set()` or `update()` then. It
   * starts with the first reader and ends just after the last, so a component that is replaced by
   * another makes one subscription. It also runs while a `load()` in the browser does. It runs while `when` gives `false` too, and never on a server.
   * What it throws is reported with `console.error`, and the resource goes on.
   */
  follow?: (resource: Resource<T>) => Cleanup | void;
  /**
   * What `dehydrate()` gave on the server. It becomes the answer for its source
   * value, if that is the first source value here, and is fresh for the first start
   * whatever `staleTime` is: a resource that hydrates makes no request until its
   * source changes, or `refetch` or `invalidate` is called. It is shown while
   * hydrating, so that the markup matches the server's. A `key` that is not the first
   * source value's is ignored (and warned about, in development).
   */
  hydrate?: ResourceDehydrated<T>;
}

/** The options of a resource of a client, which `bindResource` and `bindPages` make. Not for apps. */
export interface ClientResourceOptions<T> extends ResourceOptions<T> {
  /** `isOld` of the client, for the source value of an answer and the time when that was asked for. */
  _isOld?: (from: any, at: number) => boolean;
}

/** The answer of a resource for its current source value, as plain data to send to the client. */
export interface ResourceDehydrated<T> {
  key: string;
  data: T;
}

/** What a source gives to mean "do not fetch yet". */
/** The option of `load()`. */
export interface ResourceLoadOptions {
  /** Reject with what the request threw. Without it `load()` gives `undefined` then, and never rejects. */
  throw?: boolean;
}

export type ResourceIdle = undefined | null | false;

const isIdle = (value: unknown): value is ResourceIdle => value === undefined || value === null || value === false;

// What stands in the key for what JSON would write as `null` or drop: an object whose
// one key, a NUL, no data key can be (see `sortKeys`).
const NAN = { '\0': 'NaN' };
const INFINITY = { '\0': 'Infinity' };
const MINUS_INFINITY = { '\0': '-Infinity' };
const UNDEFINED = { '\0': 'undefined' };

// A plain object, also one from another realm (an iframe, `vm`), whose `Object.prototype`
// is not ours: its `constructor` is a function named `Object` and it has no prototype.
const isPlainObject = (value: object): boolean => {
  const prototype = Object.getPrototypeOf(value);
  if (prototype === Object.prototype || prototype === null) return true;
  return (
    Object.getPrototypeOf(prototype) === null &&
    Object.hasOwn(prototype, 'constructor') &&
    typeof prototype.constructor === 'function' &&
    prototype.constructor.name === 'Object'
  );
};

const withArticle = (name: string): string => `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`;

/**
 * The cache key of a source value: its plain copy as JSON, with the keys in order.
 * Values that JSON writes the same (`NaN` and `null`, `{ a: undefined }` and `{}`) get
 * different keys, and values that it cannot write are refused.
 */
const sortKeys = (_: string, value: unknown): unknown => {
  if (value === undefined) return UNDEFINED;
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return Number.isNaN(value) ? NAN : value > 0 ? INFINITY : MINUS_INFINITY;
  }
  // JSON would drop what these hold, and different values would share a key.
  if (value instanceof Map || value instanceof Set || typeof value === 'function' || typeof value === 'symbol') {
    throw new TypeError(`a ${value instanceof Map || value instanceof Set ? value.constructor.name : typeof value} has no JSON form`);
  }
  if (value instanceof RegExp) throw new TypeError('a RegExp has no JSON form: give `regex.source` and `regex.flags`');
  if (typeof URLSearchParams !== 'undefined' && value instanceof URLSearchParams) {
    throw new TypeError('a URLSearchParams has no JSON form: give `params.toString()`');
  }
  if (value instanceof Error) throw new TypeError(`${withArticle(value.constructor.name)} has no JSON form: give its \`message\``);
  // An object of a class with no data of its own that JSON can see (private fields, a
  // buffer, a `WeakSet`) is written as `{}` whatever it holds. A plain `{}` is fine.
  if (value && typeof value === 'object' && !Array.isArray(value) && !isPlainObject(value) && Object.keys(value).length === 0) {
    throw new TypeError(`${withArticle(value.constructor?.name ?? 'object')} has no data of its own that JSON can write: give plain data`);
  }
  // A key of only NULs gets one more, so that no data key is the marker's.
  return value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([name, item]) => [/^\0+$/.test(name) ? `${name}\0` : name, item]),
      )
    : value;
};

/** The cache key of `value`, which `given` says the origin of: `the source of x gave a value`. */
export function keyOf(value: unknown, given: string): string {
  try {
    return JSON.stringify(snapshot(value), sortKeys);
  } catch (failure) {
    // In production too: a key that others share would show one user's data to another.
    throw new Error(
      `re-runes: ${given} that cannot be turned into JSON, which is the ` +
        `cache key of its answer (${String(failure)}). Give a value of plain data, ` +
        'such as ids and strings, and have the fetcher look the rest up.',
      { cause: failure },
    );
  }
}

interface Entry<T> {
  value: T;
  /** When the answer came. */
  at: number;
  /** When it was asked for, or written. */
  sent: number;
  /** `invalidate` was called after it. */
  stale: boolean;
  /** Fresh for one start, whatever `staleTime` is: the client's first start after hydration. */
  once?: boolean;
  /** Given by `load` or `hydrate`: what the server and hydration show. */
  seeded?: boolean;
  /** Only the `initial` option: not an answer of the server, so `dehydrate()` does not give it. */
  initial?: boolean;
}

interface Request {
  key: string | null | undefined;
  controller: AbortController;
  /** `more()` of a list of pages asked for it. */
  more: boolean;
  /** `invalidate()` came while it ran and asked for nothing, so its answer is old when it comes. */
  old?: boolean;
  /** Ends when the answer has been handled, or has been dropped. */
  promise: Promise<void>;
}

/** Why the source was looked at. */
type Kind = 'start' | 'rerun' | 'refetch' | 'invalidate' | 'focus' | 'load' | 'ensure' | 'set' | 'clear';

/** What a look at the source and at `when` gave. */
interface Look<T> {
  key: Key;
  /** What the source gave, for `next` of a list of pages. */
  from?: unknown;
  /** `when` holds, or there is none. */
  on: boolean;
  launch: (signal: AbortSignal) => Promise<T>;
}

/** A source value: `undefined` is idle, `null` is a source that threw (the request reports it). */
type Key = string | null | undefined;

/**
 * Data from a request, followed as state. Read `current`, `loading` and `error`
 * where they are shown. It fetches when it is first read, and again when what the
 * source reads changes. A fetcher alone follows nothing.
 *
 * The answer of each source value is kept (see `staleTime`, `max`), so that going
 * back to an earlier source shows its data at once. A reader that goes away does
 * not clear `loading`: if the last reader leaves while a request runs, the
 * request is aborted and `loading` stays `true` until a reader starts it again.
 *
 * `current`, `loading` and `error` change one version: a reader of one of them runs
 * again when another changes. `Current` is the type of `current`: `T` when `resource()`
 * is given an `initial` that cannot be `undefined`, `T | undefined` otherwise. `Source` is
 * what the source gives when it is not idle, which `for` of `set` and `update` takes.
 */
export class Resource<T, Current extends T | undefined = T | undefined, Source = unknown> {
  readonly #source: (() => unknown) | undefined;
  readonly #when: (() => boolean) | undefined;
  readonly #fetcher: (...args: any[]) => Promise<T>;
  readonly #name: string;
  #warned = false;
  readonly #initial: T | undefined;
  readonly #staleTime: number;
  readonly #max: number;
  readonly #keepPrevious: boolean;
  readonly #refetchOnFocus: boolean;
  readonly #refetchOnReconnect: boolean;
  readonly #refetchInterval: number;
  // Without the `T` of the class: a private callback that takes the resource would make `Resource<User>`
  // something else than `Resource<unknown>`.
  readonly #follow: ((resource: Resource<any, any, any>) => Cleanup | void) | undefined;
  readonly #groups: readonly ResourceGroup[];
  /** Set once the resource is made: what is given to it is no older than that. */
  readonly #isOld: ((from: any, at: number) => boolean) | undefined;
  /** With `#isOld`: a render read `loading` as `false` while nothing followed the resource. */
  #settled = false;
  /** What the server and hydration show for `loading` of the first source value, with no answer yet. */
  readonly #initialLoading: boolean;
  readonly #firstKey: Key;
  /** Answers by source value, the least recently used first. */
  readonly #entries = new Map<string, Entry<T>>();
  /** The source value that `current`, `loading` and `error` are for. */
  #key: Key;
  /** What the source gave for `#key`. */
  #from: unknown;
  /** What `when` gave. */
  #on: boolean;
  #current: T | undefined;
  #loading: boolean;
  /** What readers were told of `Request.more`. */
  #more = false;
  /** The request that was launched last is for more than what is kept. */
  #grows = false;
  #error: unknown = undefined;
  /** `#current` is the answer of another source value than `#key`, which `keepPrevious` still shows. */
  #previous = false;
  /** `#error` is of a request for more. */
  #moreFailed = false;
  /** The newest write that `begin()` numbered, by source value, the last to write at the end. */
  readonly #order = new Map<Key, number>();
  /** The newest write of those that `#order` had no room for. */
  #forgotten = 0;
  /** The writes that had begun at the last `clear()`. */
  #cleared = 0;
  /** How often `clear()` was called, for a `load()` that was running then. */
  #clears = 0;
  /** Who shows an answer of this resource beside another one. */
  readonly #clearing = new Set<() => void>();
  /** How many `load()` calls wait for the request. */
  #loads = 0;
  /** Counts requests; only the answer of the newest one is kept. */
  #token = 0;
  #request: Request | undefined;
  /** What `follow` returned, while it runs. */
  #following: { end?: Cleanup | void } | undefined;
  /** Ends the effect that follows the source, while something reads the resource. */
  #stopEffect: Cleanup | undefined;
  /**
   * For `keyed`: called when a first reader comes, which may be after the family let go of this member.
   * @internal
   */
  _taken: (() => void) | undefined;
  /**
   * For `keyed`: called when the last reader has gone and no `load()` runs, or the last `load()` has ended with no reader.
   * @internal
   */
  _left: (() => void) | undefined;
  /** The last reader went: the effect stops after the current task, unless one comes. */
  #stopping = false;
  /** `clear` or `invalidate` came while the last reader was going: a reader that comes fetches. */
  #dropped = false;
  /** The fallback was shown in place of the real value. */
  #stood = false;
  readonly #state;

  constructor(fetcher: (context: ResourceContext) => Promise<T>, options?: ResourceOptions<T>);
  // The type of what the source gives is checked by `resource`.
  constructor(
    source: () => unknown,
    fetcher: (source: any, context: ResourceContext) => Promise<T>,
    options?: ResourceOptions<T>,
  );
  constructor(first: (...args: any[]) => unknown, second?: unknown, third?: ResourceOptions<T>) {
    let options: ResourceOptions<T> | undefined;
    if (typeof second === 'function') {
      this.#source = first;
      this.#fetcher = second as (...args: any[]) => Promise<T>;
      options = third;
    } else {
      this.#fetcher = first as (...args: any[]) => Promise<T>;
      options = second as ResourceOptions<T> | undefined;
    }
    this.#name = options?.name ?? (this.#source?.name || 'resource');
    this.#staleTime = options?.staleTime ?? 0;
    // `NaN` would never be exceeded, and the cache would grow for ever: it is the default.
    this.#max = Math.max(1, options?.max ?? 50) || 50;
    this.#keepPrevious = options?.keepPrevious ?? false;
    this.#refetchOnFocus = options?.refetchOnFocus ?? false;
    this.#refetchOnReconnect = options?.refetchOnReconnect ?? this.#refetchOnFocus;
    const every = options?.refetchInterval ?? 0;
    // A longer one than a timer can hold would go off at once.
    this.#refetchInterval = every > 0 && every < 2 ** 31 ? every : 0;
    this.#follow = options?.follow;
    this.#initial = this.#current = options?.initial;
    // Known now, so that the first start changes nothing while it is being read.
    this.#when = options?.when;
    const start = untrack(() => this.#evaluate());
    this.#key = this.#firstKey = start.key;
    this.#from = start.from;
    this.#on = start.on;
    if (options?.initial !== undefined && typeof this.#key === 'string') {
      this.#entries.set(this.#key, { value: options.initial, at: Date.now(), sent: Date.now(), stale: false, initial: true });
    }
    const hydrate = options?.hydrate;
    if (hydrate) {
      if (typeof this.#key === 'string' && hydrate.key === this.#key) {
        this.#entries.set(hydrate.key, { value: hydrate.data, at: Date.now(), sent: Date.now(), stale: false, once: true, seeded: true });
        this.#current = hydrate.data;
      } else if (DEV) {
        console.warn(
          `re-runes: the hydrate option of ${this.#name} is for another source value than the one it starts ` +
            'with, so it was ignored. Create the resource with the same source on the server and the client.',
        );
      }
    }
    this.#loading = this.#initialLoading = this.#projected();
    this.#isOld = (options as ClientResourceOptions<T> | undefined)?._isOld;
    this.#state = reactiveInstance(
      this,
      () => {
        if (onServer()) return;
        // Another reader came before the stop: what runs keeps running.
        if (this.#stopping) {
          this.#stopping = false;
          // What was dropped meanwhile is fetched for this reader.
          if (this.#dropped) {
            this.#dropped = false;
            untrack(() => this.#sync('start'));
          }
        } else this.#begin();
        return this.#halt;
      },
      undefined,
      (update) => {
        if (onServer() || isHydrating() || !this.#stood) return;
        this.#stood = false;
        update();
      },
      // A Server Component makes one for its request, and renders once.
      onServer(),
    );
    this.#groups = options?.groups ?? [];
    for (const group of this.#groups) {
      if (!(group instanceof ResourceGroup)) {
        throw new TypeError(
          `re-runes: the groups option of ${this.#name} takes what resourceGroup() gives, such as ` +
            "const orders = resourceGroup('orders'), not a name.",
        );
      }
      // A group of a module would lead from one request to the resources of another.
      if (!onServer()) group._join(this);
    }
  }

  /** The data of the current source value, or `initial` (`undefined` without it) if it has none. */
  get current(): Current {
    this.#state.watch();
    if (!this.#fallback()) {
      const other = this.#unfollowed();
      return (other ? other.current : this.#current) as Current;
    }
    const seeded = this.#seeded();
    return (seeded ? seeded.value : this.#initial) as Current;
  }

  /**
   * A request is running, or one will start for a source value that has no fresh answer.
   * It can be `true` with `error` set: a request runs again after one failed, and
   * `error` stays until one succeeds. With no reader it is what the first reader's
   * start will show.
   */
  get loading(): boolean {
    this.#state.watch();
    if (this.#fallback()) return this.#fallbackLoading();
    if (this.#stopEffect) return this.#loading;
    // Not followed: what a first reader's start will make of it, so that it need not change.
    const loading = this.#unfollowed()?.loading ?? this.#projected();
    if (this.#isOld && !loading) this.#settled = true;
    return loading;
  }

  /**
   * What the last request threw, until a later one succeeds or the source changes.
   * A rejection with `undefined` gives an `Error` that says so.
   */
  get error(): unknown {
    this.#state.watch();
    return this.#fallback() || this.#unfollowed()?.moved ? undefined : this.#error;
  }

  /**
   * With `keepPrevious`: `current` is the data of another source value than the one of now, which has no answer
   * yet, so a list can be dimmed while another filter loads. It is `false` while the same value is asked for again
   * (that is `loading`), and on the server and while hydrating.
   */
  get previous(): boolean {
    this.#state.watch();
    if (this.#fallback()) return false;
    return this.#unfollowed()?.previous ?? this.#previous;
  }

  /**
   * Fetches again for the source as it is now, and gives the answer. If a later request replaced this one, it
   * waits for the newest and gives what that one gave. It is `undefined` where nothing came: the request failed
   * (see `error`) or was given up, or the source is idle. It never rejects, and does nothing on a server.
   */
  async refetch(): Promise<T | undefined> {
    if (onServer()) return undefined;
    const clears = this.#clears;
    void untrack(() => this.#sync('refetch'));
    // Of the source value as it is now: what was kept for it is no answer to this.
    const before = this.#entry();
    while (clears === this.#clears && this.#request) await this.#request.promise;
    const entry = this.#entry();
    return clears === this.#clears && entry !== before && !entry?.initial && this.#error === undefined ? entry?.value : undefined;
  }

  /**
   * Fetches for the source as it is now, on the server too, where reading never
   * fetches, and keeps the answer so that it shows in what is rendered next and
   * `dehydrate()` gives it. Await it in a loader or a Server Component before
   * rendering. It gives the data, or `undefined` if the source is idle or the
   * request failed (see `error`); it never rejects. If a later `load`, `refetch` or
   * change of source replaced its request, it waits for the newest one and gives that
   * outcome: its data, or `undefined` if it failed.
   *
   * With `{ throw: true }` it rejects with what the request threw, so that a loader can
   * log it, answer with an error page, or tell it from an idle source. That is the way
   * to see a failure on the server, where `error` shows nothing: the browser shows the
   * fallback while it hydrates, and the HTML has to match it.
   *
   * A `clear()` while it runs gives no answer: `undefined`, or with `throw` an `AbortError`.
   *
   * On the server make the resource for the request (a Server Component, a loader):
   * one made at module level is shared by every request. A Server Component that
   * loads one is refused; a loader or a route handler that does is not caught, and
   * must never do it.
   */
  load(options?: ResourceLoadOptions): Promise<T | undefined> {
    return this.#ask('load', options);
  }

  /**
   * `load()` only where it is needed: a fresh answer (see `staleTime`) is given as it is, a request that runs for
   * the source value of now is waited for, unless `invalidate()` came after it, and only else one is sent. So two
   * parts of an app that need the same data make one request. The rest is as for `load()`.
   */
  ensure(options?: ResourceLoadOptions): Promise<T | undefined> {
    return this.#ask('ensure', options);
  }

  async #ask(kind: 'load' | 'ensure', options: ResourceLoadOptions | undefined): Promise<T | undefined> {
    // Throws for a resource of a module, on the server, while a request renders.
    this.#state.check();
    if (!onServer() && !this.#following && this.#follow) {
      untrack(() => {
        // Before the request: a drop that was missed is then older than it, and a reader that comes joins it.
        // The source first, so that what is shown is known to what follows.
        this.#move(this.#evaluate(), 'set');
        this.#hear();
      });
    }
    const clears = this.#clears;
    // The request is for this caller too: the last reader that leaves does not abort it.
    this.#loads++;
    try {
      const asked = untrack(() => this.#sync(kind));
      // Fresh, whatever else runs: `more()`, or a `refetch()` that somebody else asked for.
      if (kind === 'ensure' && typeof this.#key === 'string' && !untrack(() => this.#isMissing(this.#key, this.#from))) {
        return this.#entry()!.value;
      }
      await asked;
      // A later `load`, `refetch` or change of source replaced the request: wait for the newest.
      while (clears === this.#clears && this.#request) await this.#request.promise;
    } finally {
      // `clear()` has let go of those that ran.
      if (clears === this.#clears) {
        this.#loads--;
        this.#unhear();
      }
    }
    // What is asked for after a `clear()` is for whoever is there now, not for who asked here.
    if (clears !== this.#clears) {
      if (!options?.throw) return undefined;
      throw Object.assign(new Error('re-runes: the resource was cleared while this load() ran'), { name: 'AbortError' });
    }
    if (typeof this.#key !== 'string') return undefined;
    if (this.#error !== undefined) {
      if (options?.throw) throw this.#error;
      return undefined;
    }
    return this.#entry()?.value;
  }

  /**
   * The answer for the current source value as plain data, to send to the client
   * and give to `resource` as the `hydrate` option. It is `undefined` for an idle
   * source, with no answer yet, or after an error. Put it in the page in the way
   * that the framework passes data: a prop in Next.js, the payload in Nuxt,
   * `TransferState` in Angular, or JSON in a script tag (escape `<` as `\u003c` there).
   */
  dehydrate(): ResourceDehydrated<T> | undefined {
    if (typeof this.#key !== 'string' || this.#error !== undefined) return undefined;
    const entry = this.#entries.get(this.#key);
    // `initial` is what the client shows without an answer: the server never fetched it.
    return entry && !entry.initial ? { key: this.#key, data: entry.value } : undefined;
  }

  /**
   * Marks every cached answer stale, so that it is fetched again when its source
   * value is read next. If something reads the resource now, the current one is
   * fetched again as soon as the code that is running has ended, unless the reader has
   * gone by then. Several calls make one request, and a `set` after it makes none.
   */
  invalidate(): Promise<void> {
    for (const entry of this.#entries.values()) entry.stale = true;
    // Its answer may be from before the write. With a reader another request takes its place below.
    if (this.#request) this.#request.old = true;
    if (this.#stopping) {
      // A reader that comes in this task will fetch, so it is shown as loading from its first read.
      this.#dropped = true;
      this.#write(() => (this.#loading = this.#projected()));
    }
    if (onServer() || !this.#stopEffect || this.#stopping) return Promise.resolve();
    return untrack(() => this.#sync('invalidate'));
  }

  /**
   * Drops every cached answer, `initial` as the answer for the first source value
   * and what `load` or `hydrate` gave included, and the request that is running; the
   * data shows as `initial` (`undefined` without it) and the error is gone. If
   * something reads the resource now, the current source value is fetched again as soon
   * as the code that is running has ended, unless the reader has gone by then (a page that
   * was left just before); otherwise the next reader fetches. Call it when the data belongs to a user
   * who goes (sign-out): answers are cached by source value only, so the next user
   * must not find them. On the server it empties the cache and fetches nothing.
   */
  clear(): void {
    this._empty();
    for (const hear of [...this.#clearing]) hear();
  }

  /**
   * `clear()` as `max` of a `keyed` family does it: what `useKeepPrevious` shows of it may stay.
   * @internal
   */
  _empty(): void {
    this.#clears++;
    // Nobody waits for the requests of before, and one whose fetcher goes on after its abort may never end.
    this.#loads = 0;
    batch(() => {
      this.#entries.clear();
      this.#order.clear();
      this.#cleared = lastWrite();
      this.#cancel();
      this.#write(() => {
        this.#show(this.#initial);
        this.#loading = this.#projected();
      });
      if (this.#stopping) this.#dropped = true;
      if (onServer() || !this.#stopEffect || this.#stopping) return;
      // Not `keepPrevious`: nothing is kept, and the source may have moved.
      untrack(() => this.#sync('clear'));
    });
    this.#unhear();
  }

  /**
   * Writes the data of the current source value, for an optimistic update or the
   * answer to a write. It is as fresh as an answer, and a request that is running is
   * dropped: its answer would overwrite this one.
   *
   * After an `await` the source may have moved on. `for` says which source value the data
   * belongs to: it is kept for that one, and shown only if it is the current one. Nothing is
   * written for a value that means "do not fetch".
   */
  set(value: T, options?: { for: Source }): void {
    this.#state.check();
    const key = this.#written(options);
    if (options && key !== this.#key) {
      if (typeof key === 'string') this.#store(key, value);
      return;
    }
    if (options && key === undefined) return;
    this.#cancel();
    this.#write(() => {
      this.#show(value);
      if (typeof this.#key === 'string') this.#store(this.#key, value);
    });
  }

  /**
   * Begins a write whose answer comes later: call it before the request, and `set()` on what it
   * gives with the answer. That `set()` is the one above, but it writes nothing and gives `false`
   * if a write that began later has already written this source value, or if `clear()` was called
   * since: call `invalidate()` then, to ask what is true now. A write that never calls `set()`,
   * because its request failed, holds up no other.
   */
  begin(): ResourceWrite<T, Source> {
    const write = nextWrite();
    const isCleared = () => write <= this.#cleared;
    return {
      get cleared() {
        return isCleared();
      },
      set: (value, ...[options]) => this._write(COUNT, write, value, options as { for: Source } | undefined),
    };
  }

  /**
   * `set()` with the number of a write: not for apps, which call `begin()`. A computed name (a symbol)
   * would make bundlers keep this class where nothing uses it.
   * @internal
   */
  _write(count: object, write: number, value: T, options?: { for: Source }): boolean {
    if (count !== COUNT) {
      throw new TypeError(`re-runes: ${this.#name} and the group of this write are from two copies of @re-runes/core: install one`);
    }
    this.#state.check();
    if (write <= this.#cleared) return false;
    const key = this.#written(options);
    if ((options && key === undefined) || write < (this.#order.get(key) ?? this.#forgotten)) return false;
    this.#order.delete(key);
    this.#order.set(key, write);
    if (this.#order.size > this.#max) {
      const [oldest, number] = this.#order.entries().next().value!;
      this.#order.delete(oldest);
      this.#forgotten = Math.max(this.#forgotten, number);
    }
    this.set(value, options);
    return true;
  }

  /**
   * Changes the answer of the current source value, or of the one that `for` names, when only
   * a part of it is known: a price that was pushed, a line of a list. The answer stays as old as
   * it was, so it is fetched again when it would have been, and a request that is running goes on
   * and replaces it. `fn` is given the answer and returns the next one, without changing the one
   * it is given. With no answer for that source value it is not called.
   */
  update(fn: (current: T) => T, options?: { for: Source }): void {
    this.#change(fn, options, false);
  }

  /**
   * `update()` that also writes where no answer is kept yet: `fn` is then given `initial` (`undefined` without it), and
   * what it returns shows until the answer comes, which the next reader asks for. A request that is running goes on
   * and replaces what was written, with what the server knew when it was sent. So it is for a part that the next answer
   * has as well, such as a line that was pushed; `set()` is for an answer, and drops the request.
   */
  patch(fn: (current: Current) => T, options?: { for: Source }): void {
    this.#change(fn as (current: T) => T, options, true);
  }

  #change(fn: (current: T) => T, options: { for: Source } | undefined, makes: boolean): void {
    this.#state.check();
    const key = this.#written(options);
    if (typeof key !== 'string') return;
    const kept = this.#entries.get(key);
    if (!kept && !makes) return;
    const next = untrack(() => fn(kept ? kept.value : this.#initial!));
    // What `fn` did may have dropped or replaced the answer.
    let entry = this.#entries.get(key);
    if (!entry) {
      if (!makes) return;
      // No answer of the server: it is asked for, and `dehydrate()` does not give it.
      this.#store(key, next);
      entry = this.#entries.get(key)!;
      entry.stale = entry.initial = true;
    }
    entry.value = next;
    if (key !== this.#key) return;
    this.#write(() => {
      this.#current = next;
      this.#previous = false;
    });
  }

  /** The key that a write is for. With no reader the source may have moved since: the current one is what it gives now. */
  #written(options: { for: unknown } | undefined): Key {
    return untrack(() => {
      if (!this.#stopEffect) void this.#sync('set');
      if (!options) return this.#key;
      return isIdle(options.for) ? undefined : this.#keyOf(options.for);
    });
  }

  /**
   * Whether something reads the resource, or a request of it runs: `keyed` drops no such member.
   * @internal
   */
  _held(readers = false): boolean {
    return this.#stopEffect !== undefined || (!readers && this.#request !== undefined);
  }

  #entry(): Entry<T> | undefined {
    return typeof this.#key === 'string' ? this.#entries.get(this.#key) : undefined;
  }

  /**
   * The answer that is kept for the source value of `#key`, whatever is shown, and followed by nothing.
   * @internal
   */
  _kept(): T | undefined {
    return this.#entry()?.value;
  }

  /**
   * For `hasMore`: the answer of the source value of now, not one that `keepPrevious` shows, and that value.
   * @internal
   */
  _answer(): [answer: T | undefined, from: unknown] {
    this.#state.watch();
    if (this.#fallback()) {
      const seeded = this.#seeded();
      return [seeded ? seeded.value : this.#initial, this.#from];
    }
    const other = this.#unfollowed();
    return other ? [other.kept, other.from] : [this._kept(), this.#from];
  }

  /**
   * For `useKeepPrevious`: whether the source value of now has an answer, which `initial` is not.
   * @internal
   */
  _answered(): boolean {
    this.#state.watch();
    const entry = this.#fallback() ? this.#seeded() : (this.#unfollowed() ?? { entry: this.#entry() }).entry;
    return entry !== undefined && !entry.initial;
  }

  /**
   * Calls `hear` at each `clear()`, until what it gives is called. To read the resource for that would follow it, and ask.
   * @internal
   */
  _onClear(hear: () => void): () => void {
    this.#clearing.add(hear);
    return () => void this.#clearing.delete(hear);
  }

  /**
   * For `loadingMore`: a request of `_grow` runs.
   * @internal
   */
  _growing(): boolean {
    this.#state.watch();
    return !this.#fallback() && !this.#unfollowed() && this.#request?.more === true;
  }

  /**
   * For `moreError`: what a request of `_grow` threw, also one that had to ask for the whole list.
   * @internal
   */
  _growError(): unknown {
    const error = this.error;
    return this.#moreFailed ? error : undefined;
  }

  /**
   * For the launch of a whole request: whether it takes the place of one for more, and has to ask for that too.
   * @internal
   */
  _grows(): boolean {
    return this.#grows;
  }

  /**
   * For `more()`: a request for more of the answer that is kept. `plan` is given that answer, its source value,
   * and whether it is old or asked for now, and gives what to launch, or `undefined` for nothing. What is launched
   * gives a function that makes the answer of the one that is kept when it comes. The promise ends when more has
   * come or failed, also by a request that took the place of this one.
   * @internal
   */
  _grow(
    // `any` and not `T`, as for `#follow`: the parameters of a function that takes a function are not compared
    // loosely, so `T` here would fix it.
    plan: (kept: any, from: unknown, old: boolean) => ((signal: AbortSignal) => Promise<(kept: any) => any>) | undefined,
  ): Promise<void> {
    if (onServer()) return Promise.resolve();
    return untrack(() => {
      // With no reader, a new source value is looked at and not asked for, as for a write.
      this.#move(this.#evaluate(), this.#stopEffect ? 'rerun' : 'set');
      const running = this.#request;
      const key = this.#key;
      if (running?.more && !running.old) return this.#grown(key);
      const entry = typeof key === 'string' ? this.#entries.get(key) : undefined;
      const launch = entry && this.#on ? plan(entry.value, this.#from, entry.stale || running !== undefined) : undefined;
      if (!launch) return Promise.resolve();
      this.#write(() => {
        this.#fetch(key, launch, false, true);
        this.#loading = true;
      });
      return this.#grown(key);
    });
  }

  async #grown(key: Key): Promise<void> {
    for (let request; (request = this.#request)?.more && request.key === key; ) await request.promise;
  }

  /** On the server and while hydrating the HTML must match, so the constructed values show. */
  #fallback(): boolean {
    if (!onServer() && !isHydrating()) return false;
    this.#stood = true;
    return true;
  }

  /**
   * With no reader, the source may have moved since the last one: what shows then is
   * for the source value that it gives now, without writing anything.
   */
  #unfollowed(): { current: T | undefined; previous: boolean; kept: T | undefined; entry: Entry<T> | undefined; from: unknown; loading: boolean; moved: boolean } | undefined {
    if (this.#stopEffect || onServer() || isHydrating() || !(this.#source || this.#when)) return undefined;
    const { key, from, on } = untrack(() => this.#evaluate());
    const moved = key !== this.#key;
    if (!moved && on === this.#on) return undefined;
    const entry = typeof key === 'string' ? this.#entries.get(key) : undefined;
    return {
      ...(moved ? this.#carried(entry) : { current: this.#current, previous: this.#previous }),
      kept: entry?.value,
      entry,
      from,
      loading: on && key !== undefined && this.#isMissing(key, from),
      moved,
    };
  }

  /** The answer that `load` or `hydrate` gave for the current source value. */
  #seeded(): Entry<T> | undefined {
    const entry = this.#entry();
    return entry?.seeded ? entry : undefined;
  }

  /** `loading` on the server and while hydrating: only what was given to it is an answer. */
  #fallbackLoading(): boolean {
    if (this.#key === undefined || this.#seeded()) return false;
    return this.#key !== this.#firstKey ? this.#on : this.#initialLoading;
  }

  #projected(): boolean {
    return this.#on && this.#key !== undefined && (this.#request !== undefined || this.#isMissing(this.#key, this.#from));
  }

  /** Follows the source: starts with the first reader. */
  #begin(): void {
    this._taken?.();
    // The client may have dropped the answer since a render showed it as settled: the start then tells it.
    this.#loading = !this.#settled && this.#projected();
    this.#settled = false;
    // The last reader may have left while `more()` ran.
    this.#more = this.#request?.more === true;
    let first = true;
    const stopEffect = effect(() => {
      const kind: Kind = first ? 'start' : 'rerun';
      first = false;
      this.#move(this.#evaluate(), kind);
    });
    const unlisten = this.#listen();
    this.#stopEffect = () => {
      stopEffect();
      unlisten?.();
    };
    // After the effect, so that the source value that is shown is known to what follows. And after
    // `#stopEffect` is there: an `invalidate()` as it starts, for what was missed while nobody
    // read, fetches only for a resource that is followed.
    this.#hear();
  }

  /** Starts `follow`, for a reader or for a `load()` that runs. */
  #hear(): void {
    if (this.#following || !this.#follow) return;
    const following: { end?: Cleanup | void } = (this.#following = {});
    following.end = this.#followed(() => this.#follow!(this));
    // It called `clear()`, before there was anything to end.
    if (this.#following !== following && following.end) this.#followed(following.end);
  }

  /** Ends it with the last of those. */
  #unhear(): void {
    if (this.#stopEffect || this.#loads) return;
    const end = this.#following?.end;
    this.#following = undefined;
    this._left?.();
    if (end) this.#followed(end);
  }

  /** The last reader went. Another one may come in the same commit, so wait a task. */
  readonly #halt = (): void => {
    this.#stopping = true;
    queueMicrotask(() => {
      if (!this.#stopping) return;
      this.#stopping = false;
      this.#dropped = false;
      this.#stopEffect?.();
      this.#stopEffect = undefined;
      this.#unhear();
      if (!this.#loads) this.#cancel();
    });
  };

  /** A fetcher alone follows nothing; in development, reading state in it is warned about once. */
  #alone(signal: AbortSignal): Promise<T> {
    const { value, read } = probe(() => this.#fetcher({ signal }));
    if (DEV && read && !this.#warned) {
      this.#warned = true;
      const which = this.#name === 'resource' ? 'a resource' : `the resource "${this.#name}"`;
      console.warn(
        `re-runes: the fetcher of ${which} read state, which a resource with a fetcher alone does not ` +
          'follow: a change of it fetches nothing. Give that state as the source: ' +
          'resource(() => state, (state, { signal }) => ...).',
      );
    }
    return value;
  }

  /** Runs `follow`, or what it returned. A throw is reported: the resource has an answer to show. */
  #followed<R>(run: () => R): R | undefined {
    try {
      return untrack(run);
    } catch (error) {
      console.error(`re-runes: the follow option of ${this.#name} threw. The resource goes on without it.`, error);
      return undefined;
    }
  }

  #listen(): Cleanup | undefined {
    const focus = this.#refetchOnFocus;
    const reconnect = this.#refetchOnReconnect;
    const every = this.#refetchInterval;
    if (!(focus || reconnect || every) || onServer()) return;
    // A test that runs as a browser may have neither.
    const page = typeof document === 'undefined' ? undefined : document;
    const view = typeof window === 'undefined' ? undefined : window;
    const hidden = () => page?.visibilityState === 'hidden';
    const back = () => void untrack(() => this.#sync('focus'));
    const again = () => {
      if (!this.#request) void untrack(() => this.#sync('refetch'));
    };
    /** The timer went off while the tab was hidden. */
    let missed = false;
    const timer = every
      ? setInterval(() => {
          missed = hidden();
          if (!missed) again();
        }, every)
      : undefined;
    const shown = () => {
      if (hidden()) return;
      if (missed) again();
      else if (focus) back();
      missed = false;
    };
    if (focus || every) page?.addEventListener('visibilitychange', shown);
    if (reconnect) view?.addEventListener('online', back);
    return () => {
      clearInterval(timer);
      page?.removeEventListener('visibilitychange', shown);
      view?.removeEventListener('online', back);
    };
  }

  /**
   * The source value as a key, and how to fetch for it. Where an effect runs it,
   * the source is followed, and so is every deep read that the copy makes. A
   * fetcher alone follows nothing.
   */
  #evaluate(): Look<T> {
    let on = true;
    let value: unknown;
    // What `when` and the source read is followed by the resource, and a component follows
    // the resource: in development it is no read that nobody follows.
    const heard = DEV ? readHook : null;
    if (heard) setReadHook(null);
    try {
      on = !this.#when || !!this.#when();
      // Also while it is off: a write is for the source value of now.
      value = this.#source?.();
    } catch (error) {
      return { key: null, on, launch: () => Promise.reject(error) };
    } finally {
      if (heard) setReadHook(heard);
    }
    if (!this.#source) return { key: '', on, launch: (signal) => this.#alone(signal) };
    if (isIdle(value)) return { key: undefined, on, launch: () => Promise.reject(new Error('idle')) };
    return { key: this.#keyOf(value), from: value, on, launch: (signal) => untrack(() => this.#fetcher(value, { signal })) };
  }

  #keyOf(value: unknown): string {
    return keyOf(value, `the source of ${this.#name} gave a value`);
  }

  #undefinedError(): Error {
    const which = this.#name === 'resource' ? 'a resource' : `the resource "${this.#name}"`;
    return new Error(`re-runes: ${which} failed with undefined: its fetcher rejected with it, or its source threw it`);
  }

  #isMissing(key: Key, from: unknown): boolean {
    const entry = typeof key === 'string' ? this.#entries.get(key) : undefined;
    return !entry || entry.stale || (!entry.once && Date.now() - entry.at >= this.#staleTime) || this.#isDropped(entry, from);
  }

  /** Whether the client says that the answer is old. It only asks, as a render does it too. */
  #isDropped(entry: Entry<T>, from: unknown): boolean {
    if (!this.#isOld || onServer()) return false;
    // What it reads is its own: in development it is no read that nobody follows.
    const heard = DEV ? readHook : null;
    if (heard) setReadHook(null);
    try {
      return untrack(() => this.#isOld!(from, entry.sent));
    } catch (error) {
      console.error(`re-runes: isOld of the client of ${this.#name} threw. Its answer is taken as it is.`, error);
      return false;
    } finally {
      if (heard) setReadHook(heard);
    }
  }

  /** Keeps an answer as the most recently used, and drops the least recently used beyond `max`. */
  #store(key: string, value: T, seeded = false, sent = Date.now()): void {
    this.#entries.delete(key);
    this.#entries.set(key, { value, at: Date.now(), sent, stale: false, seeded });
    // One that is not shown must not push out the one that is.
    if (key !== this.#key && typeof this.#key === 'string') this.#touch(this.#key);
    while (this.#entries.size > this.#max) this.#entries.delete(this.#entries.keys().next().value!);
  }

  #touch(key: string): Entry<T> | undefined {
    const entry = this.#entries.get(key);
    if (entry) {
      this.#entries.delete(key);
      this.#entries.set(key, entry);
    }
    return entry;
  }

  #cancel(): void {
    this.#token++;
    const request = this.#request;
    this.#request = undefined;
    if (request) untrack(() => request.controller.abort());
  }

  /** `value` is of the source value of now, and nothing is asked for. */
  #show(value: T | undefined): void {
    this.#current = value;
    this.#error = undefined;
    this.#loading = this.#previous = this.#moreFailed = false;
  }

  /** What shows for a source value that has just come: its answer, or that of the value before. */
  #carried(entry: Entry<T> | undefined): { current: T | undefined; previous: boolean } {
    // What shows now is an answer, and not `initial`, which belongs to no source value but the first.
    const previous = !entry && this.#keepPrevious && (this.#previous || this.#entry() !== undefined);
    return { current: entry ? entry.value : this.#keepPrevious ? this.#current : this.#initial, previous };
  }

  /** Changes what readers see, and tells them if something differs. */
  #write(change: () => void): void {
    const seen = () => [this.#current, this.#loading, this.#error, this.#previous, this.#moreFailed];
    const before = seen();
    change();
    // `Object.is`: a `NaN` answer written again is not a change.
    const more = this.#request?.more === true;
    if (more === this.#more && seen().every((value, n) => Object.is(value, before[n]))) return;
    this.#more = more;
    batch(() => this.#state.changed());
  }

  #sync(kind: Kind): Promise<void> {
    this.#move(this.#evaluate(), kind);
    return this.#request?.promise ?? Promise.resolve();
  }

  /**
   * Shows what is known of `key`, and fetches if that is needed. A change of source
   * shows the cached answer for the new value (or `initial`) in the same step, and
   * leaves out the error of the old one. The same value again changes nothing, but
   * for a start or a focus when its answer is stale; one request runs for a value
   * at a time, and a start that finds it running joins it. `when` turning `true` is a start.
   */
  #move({ key, from, on, launch }: Look<T>, kind: Kind): void {
    const moved = key !== this.#key;
    this.#from = from;
    const kept = typeof key === 'string' ? this.#entries.get(key) : undefined;
    // For good: the request for a new one may be given up, and the client has then been asked again.
    if (kept && !kept.stale && this.#isDropped(kept, from)) kept.stale = true;
    const begins = on && (kind === 'start' || !this.#on);
    this.#on = on;
    if (!on) this.#cancel();
    let need: boolean;
    if (moved) {
      this.#cancel();
      // What hydration gave was for the first start only.
      this.#spend(this.#key);
      // A call for a request sends one, also where the answer that is kept is fresh.
      need = key !== undefined && (kind === 'load' || kind === 'refetch' || this.#isMissing(key, from));
    } else if (kind === 'refetch' || kind === 'invalidate' || kind === 'load' || kind === 'clear') {
      need = key !== undefined;
    } else if (kind === 'rerun' && !begins) {
      // The source read something that changed, and gives the same value.
      need = false;
    } else {
      need = key !== undefined && (!this.#request || this.#request.old === true) && this.#isMissing(key, from);
    }
    // `more()` runs, and its page would be lost with the request: this one asks for it too.
    const grows = !moved && kind !== 'clear' && this.#request?.more === true;
    if (kind === 'set' || !on) need = false;
    if (begins && kind !== 'set') this.#spend(key);
    this.#write(() => {
      if (moved) {
        const entry = typeof key === 'string' ? this.#touch(key) : undefined;
        const { current, previous } = this.#carried(entry);
        this.#show(current);
        this.#previous = previous;
        this.#key = key;
      }
      const later = kind === 'clear' || kind === 'invalidate';
      if (need) this.#fetch(key, later ? this.#later(launch) : launch, kind === 'load' || kind === 'ensure', false, grows);
      this.#loading = key !== undefined && this.#request !== undefined;
    });
  }

  #spend(key: Key): void {
    const entry = typeof key === 'string' ? this.#entries.get(key) : undefined;
    if (entry) entry.once = false;
  }

  /**
   * `launch` in a microtask, after a render that waits in one: the page that was left just
   * before is then gone, and its request would only be aborted. Asked for already, so that
   * readers see it as loading and whatever replaces it cancels it.
   */
  #later(launch: (signal: AbortSignal) => Promise<T>): (signal: AbortSignal) => Promise<T> {
    return async (signal) => {
      renderWaitingReaders();
      await undefined;
      if (this.#stopping && !this.#loads && !signal.aborted) {
        // A reader that still comes fetches.
        this.#cancel();
        this.#dropped = true;
      }
      // Cancelled, so its answer is dropped.
      return signal.aborted ? (undefined as T) : launch(signal);
    };
  }

  /**
   * With `more`, what `launch` gives makes the answer of the one that is kept when it comes. With `grows` it is
   * a whole answer, for which `launch` asks for more than what is kept.
   */
  #fetch(key: Key, launch: (signal: AbortSignal) => Promise<T>, seeded: boolean, more: false, grows: boolean): void;
  #fetch(key: Key, launch: (signal: AbortSignal) => Promise<(kept: any) => any>, seeded: boolean, more: true): void;
  #fetch(key: Key, launch: (signal: AbortSignal) => Promise<any>, seeded = false, more = false, grows = more): void {
    const kept = more && !this.#request && typeof key === 'string' ? this.#entries.get(key) : undefined;
    // A list with one page more is as old as the rest of it, unless all of it is asked for (see `_grow`).
    const sent = kept && !kept.stale ? kept.sent : Date.now();
    this.#cancel();
    this.#grows = grows;
    const token = this.#token;
    const controller = new AbortController();
    let launched: Promise<any>;
    try {
      launched = launch(controller.signal);
    } catch (error) {
      launched = Promise.reject(error);
    }
    const handled = Promise.resolve(launched).then(
      (given) => {
        if (token !== this.#token) return;
        const value: T = more ? given(this._kept()) : given;
        const old = this.#request?.old;
        this.#request = undefined;
        this.#write(() => {
          if (typeof key === 'string') {
            this.#store(key, value, seeded, sent);
            if (old) this.#entries.get(key)!.stale = true;
          }
          this.#show(value);
        });
      },
      (error: unknown) => {
        if (token !== this.#token) return;
        this.#request = undefined;
        this.#write(() => {
          // The entry keeps its data. A rejection with `undefined` would read as no error.
          this.#error = error === undefined ? this.#undefinedError() : error;
          this.#moreFailed = grows;
          this.#loading = false;
        });
        // On a server a group has no members.
        const failed = this.#error;
        if (!onServer()) untrack(() => this.#groups.forEach((group) => group._failed(failed, this.#name)));
      },
    );
    // A fetcher that does not listen to its signal may never end, and who waits goes on with what took its place.
    const promise = new Promise<void>((resolve, reject) => {
      handled.then(resolve, reject);
      controller.signal.addEventListener('abort', () => resolve());
    });
    this.#request = { key, controller, more: grows, promise };
  }
}

/**
 * A fetch that follows state. With a `source`, only the source is followed and its
 * value is given to the fetcher; `undefined`, `null` or `false` means "do not fetch
 * yet". With a fetcher alone, nothing is followed: give state that it needs as the source.
 */
export function resource<T>(
  fetcher: (context: ResourceContext) => Promise<T>,
  options: ResourceOptions<T> & { initial: NoInfer<T> },
): Resource<T, T, never>;
export function resource<T>(
  fetcher: (context: ResourceContext) => Promise<T>,
  options?: ResourceOptions<T>,
): Resource<T, T | undefined, never>;
export function resource<S, T>(
  source: () => S,
  fetcher: (source: Exclude<S, ResourceIdle>, context: ResourceContext) => Promise<T>,
  options: ResourceOptions<T> & { initial: NoInfer<T> },
): Resource<T, T, Exclude<S, ResourceIdle>>;
export function resource<S, T>(
  source: () => S,
  fetcher: (source: Exclude<S, ResourceIdle>, context: ResourceContext) => Promise<T>,
  options?: ResourceOptions<T>,
): Resource<T, T | undefined, Exclude<S, ResourceIdle>>;
export function resource(first: any, second?: any, third?: any): Resource<any, any, any> {
  return new Resource(first, second, third);
}
