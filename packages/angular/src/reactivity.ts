// Reactive built-ins and values from outside, as in `svelte/reactivity`. They are built on
// `@re-runes/core` and reach Angular through the bridge (see bridge.ts): they last as long as
// the injection context that made them (a component, a service), or for ever when made at module level.
import { createWatch, REACTIVE_NODE, setActiveConsumer } from '@angular/core/primitives/signals';
import * as core from '@re-runes/core/reactivity';
import { snapshot } from '@re-runes/core';
import { bridged, bridgedParams, bridgeOwner, bridgeRead } from './bridge';
import { DEV } from './dev';
import { forEver } from './internal';

export { fetchClient, HttpError, ResourceGroup, resourceGroup } from '@re-runes/core/reactivity';
export type { BoundPages, BoundResource, FetchCall, FetchClientOptions, Keyed, KeyedOptions, PageContext, PagesOptions, PersistedOptions, PersistedStorage, ResourceClient, ResourceContext, ResourceDehydrated, ResourceLoadOptions, ResourceGroupOptions, ResourceGroupWrite, ResourceIdle, ResourceOptions, ResourceWrite, SearchParamOptions } from '@re-runes/core/reactivity';

const follow = <T extends object>(value: T, represent: () => unknown, isWrite?: (key: PropertyKey) => boolean): T =>
  bridged(bridgeOwner(value), represent, isWrite);

/** A `Map` that Angular follows. */
export class ReactiveMap<K, V> extends core.ReactiveMap<K, V> {
  constructor(entries?: Iterable<readonly [K, V]> | null) {
    super(entries);
    return follow(this, () => [...this].map(([k, v]) => [k, snapshot(v)]), (key) => ['set', 'delete', 'clear'].includes(key as string));
  }
}

/** A `Set` that Angular follows. */
export class ReactiveSet<T> extends core.ReactiveSet<T> {
  constructor(values?: Iterable<T> | null) {
    super(values);
    return follow(this, () => [...this].map((v) => snapshot(v)), (key) => ['add', 'delete', 'clear'].includes(key as string));
  }
}

/** The arguments of `new Date`. `ConstructorParameters` keeps only the last of its overloads. */
type DateArgs =
  | []
  | [value: number | string | Date]
  | [year: number, monthIndex: number, date?: number, hours?: number, minutes?: number, seconds?: number, ms?: number];

/** A `Date` that Angular follows. */
export class ReactiveDate extends core.ReactiveDate {
  constructor(...args: DateArgs) {
    super(...(args as unknown as []));
    return follow(this, () => this.getTime(), (key) => typeof key === 'string' && key.startsWith('set'));
  }
}

/** A `URLSearchParams` that Angular follows. */
export class ReactiveURLSearchParams extends core.ReactiveURLSearchParams {
  constructor(init?: ConstructorParameters<typeof URLSearchParams>[0]) {
    super(init);
    return bridgedParams(bridgeOwner(this));
  }
}

/** A `URL` that Angular follows, `searchParams` included. */
export class ReactiveURL extends core.ReactiveURL {
  constructor(url: string | URL, base?: string | URL) {
    super(url, base);
    return follow(this, () => this.href);
  }
}

const followValue = <T extends { current: unknown }>(value: T): T =>
  follow(value, () => snapshot(value.current), (key) => key !== 'current' && key !== 'toString');

/** State kept in `localStorage` or `sessionStorage` under `key`. */
export class Persisted<T> extends core.Persisted<T> {
  constructor(...args: ConstructorParameters<typeof core.Persisted<T>>) {
    super(...args);
    return followValue(this);
  }
}

export function persisted<T>(key: string, initial: T, options?: core.PersistedOptions<T>): core.Persisted<T> {
  return new Persisted(key, initial, options);
}

/**
 * State tied to the current history entry: kept in `sessionStorage` under the entry's key, so
 * Back, Forward and a reload find it again, and a new entry starts from `initial`. It needs the
 * Navigation API for the key; without it this is plain state that is not kept.
 */
export function entryState<T>(name: string, initial: T): core.Persisted<T> {
  return followValue(core.entryState(name, initial));
}

/** A value in the URL's search parameters. */
export class SearchParam<T> extends core.SearchParam<T> {
  constructor(...args: ConstructorParameters<typeof core.SearchParam<T>>) {
    super(...args);
    return followValue(this);
  }
}

export function searchParam(name: string, options?: core.SearchParamOptions<string>): SearchParam<string>;
export function searchParam<T>(name: string, options: core.SearchParamOptions<T> & { default: T; parse: (text: string) => T }): SearchParam<T>;
export function searchParam(name: string, options: core.SearchParamOptions<string | null> & { default: null }): SearchParam<string | null>;
export function searchParam<T>(name: string, options?: core.SearchParamOptions<T>): SearchParam<T> {
  return new SearchParam<T>(name, options);
}

/**
 * A source that reads Angular's signals is not followed by core's graph, so a watch of Angular's
 * tells it when the source may have a new value. It runs while the resource is followed, and
 * needs no injection context. It runs again in a microtask, as Angular does not allow a write
 * in the middle of a notification, and tells the resource only when the watch found a change.
 */
function followed<T>(source: () => T): () => T {
  const read = core.createSubscriber((update) => {
    let alive = true;
    let ran = false;
    const watch = createWatch(
      () => {
        ran = true;
        try {
          source();
        } catch {
          // The resource reports it as `error`.
        }
      },
      (w) =>
        queueMicrotask(() => {
          if (!alive) return;
          ran = false;
          w.run();
          if (ran) update();
        }),
      true,
    );
    watch.run();
    return () => {
      alive = false;
      watch.destroy();
    };
  });
  return () => {
    read();
    return source();
  };
}

/** A fetcher alone, run so that no Angular consumer follows what it reads; in development, reading state is warned about once. */
function alone(fetcher: (context: core.ResourceContext) => Promise<unknown>, name: string | undefined) {
  let warned = false;
  return (context: core.ResourceContext) => {
    let read = false;
    const previous = setActiveConsumer({ ...REACTIVE_NODE, consumerAllowSignalWrites: true, consumerOnSignalRead: () => (read = true) });
    try {
      return fetcher(context);
    } finally {
      setActiveConsumer(previous);
      if (DEV && read && !warned) {
        warned = true;
        const which = name ? `the resource "${name}"` : 'a resource';
        console.warn(
          `re-runes: the fetcher of ${which} read state, which a resource with a fetcher alone does not ` +
            'follow: a change of it fetches nothing. Give that state as the source: ' +
            'resource(() => state, (state, { signal }) => ...).',
        );
      }
    }
  };
}

/** The arguments of a resource, with a source that Angular's signals can change followed. */
function followedArgs(args: unknown[]): [never, never, never] {
  const hasSource = typeof args[1] === 'function';
  const options = { ...(args[hasSource ? 2 : 1] as core.ResourceOptions<unknown> | undefined) };
  if (options.when) options.when = followed(options.when);
  if (!hasSource) return [alone(args[0] as (context: core.ResourceContext) => Promise<unknown>, options.name), options] as unknown as [never, never, never];
  const source = args[0] as () => unknown;
  options.name ??= source.name || undefined;
  return [followed(source), args[1], options] as [never, never, never];
}

/** What is read of a resource. All of it is of one version, so `loading` stands for it. */
const READS = /* @__PURE__ */ new Set<PropertyKey>(['current', 'loading', 'error', 'previous']);

/** Server data followed by Angular: `current`, `loading` and `error` are reads, the methods are not. */
export class Resource<T, Current extends T | undefined = T | undefined, Source = unknown> extends core.Resource<T, Current, Source> {
  constructor(fetcher: (context: core.ResourceContext) => Promise<T>, options?: core.ResourceOptions<T>);
  constructor(
    source: () => unknown,
    fetcher: (source: any, context: core.ResourceContext) => Promise<T>,
    options?: core.ResourceOptions<T>,
  );
  constructor(...args: unknown[]) {
    super(...followedArgs(args));
    return follow(this, () => this.loading, (key) => !READS.has(key));
  }
}

/** A fetch that follows state; see `resource` of `@re-runes/core/reactivity`. */
export function resource<T>(
  fetcher: (context: core.ResourceContext) => Promise<T>,
  options: core.ResourceOptions<T> & { initial: NoInfer<T> },
): core.Resource<T, T, never>;
export function resource<T>(fetcher: (context: core.ResourceContext) => Promise<T>, options?: core.ResourceOptions<T>): core.Resource<T, T | undefined, never>;
export function resource<S, T>(
  source: () => S,
  fetcher: (source: Exclude<S, core.ResourceIdle>, context: core.ResourceContext) => Promise<T>,
  options: core.ResourceOptions<T> & { initial: NoInfer<T> },
): core.Resource<T, T, Exclude<S, core.ResourceIdle>>;
export function resource<S, T>(
  source: () => S,
  fetcher: (source: Exclude<S, core.ResourceIdle>, context: core.ResourceContext) => Promise<T>,
  options?: core.ResourceOptions<T>,
): core.Resource<T, T | undefined, Exclude<S, core.ResourceIdle>>;
export function resource(...args: unknown[]): core.Resource<any, any, any> {
  return new (Resource as new (...args: unknown[]) => Resource<any, any, any>)(...args);
}

/** A `resource` for an HTTP client; see `bindResource` of `@re-runes/core/reactivity`. */
export const bindResource = /* @__PURE__ */ core.bindWith(resource);

/** The same of a list of pages. */
const PAGE_READS = /* @__PURE__ */ new Set<PropertyKey>(['current', 'loading', 'error', 'previous', 'hasMore', 'loadingMore', 'moreError']);

/** A list that grows page by page, followed by Angular: `hasMore` and `loadingMore` are reads too. */
export class Pages<P, Current extends P[] | undefined = P[] | undefined, Source = unknown> extends core.Pages<P, Current, Source> {
  constructor(fetcher: (context: core.PageContext<any>) => Promise<P>, options: core.PagesOptions<P, any, never>);
  constructor(
    source: () => unknown,
    fetcher: (source: any, context: core.PageContext<any>) => Promise<P>,
    options: core.PagesOptions<P, any, any>,
  );
  constructor(...args: unknown[]) {
    super(...followedArgs(args));
    return follow(this, () => this.loading, (key) => !PAGE_READS.has(key));
  }
}

/** A list that grows page by page; see `pages` of `@re-runes/core/reactivity`. */
export const pages = ((...args: [never, never, never]) => new Pages(...args)) as unknown as typeof core.pages;

/** A `pages` for an HTTP client; see `bindPages` of `@re-runes/core/reactivity`. */
export const bindPages = /* @__PURE__ */ core.bindPagesWith(pages);

/** A resource for each key; see `keyed` of `@re-runes/core/reactivity`. A member that was read is never dropped here. */
export const keyed = /* @__PURE__ */ core.keyedWith(forEver, false);

/** Whether a media query matches, followed while its component lives. */
export class MediaQuery extends core.MediaQuery {
  constructor(query: string, fallback?: boolean) {
    super(query, fallback);
    return followValue(this);
  }
}

/**
 * A value read from outside, with `current`, followed while its component lives: what `MediaQuery`
 * and the window values are built on. `read` gives the value, `start` listens and gets a function to
 * call on a change, and `fallback` is what the server and hydration give.
 */
export class ReactiveValue<T> extends core.ReactiveValue<T> {
  constructor(...args: ConstructorParameters<typeof core.ReactiveValue<T>>) {
    super(...args);
    return followValue(this);
  }
}

/**
 * Lets runes follow a value from outside. Call the function it returns where the value is
 * read. `start` runs when the first read happens and what it returns runs when the component
 * that made the subscriber goes.
 */
export function createSubscriber(start: Parameters<typeof core.createSubscriber>[0]): () => void {
  const read = core.createSubscriber(start);
  const owner = bridgeOwner({});
  return () => {
    bridgeRead(owner, 'all', read);
    // For core too, which says whether an assigned `$derived` that called this is out of date.
    read();
  };
}
