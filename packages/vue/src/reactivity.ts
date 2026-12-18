// Reactive built-ins and values from outside, as in `svelte/reactivity`. `ReactiveMap` and
// `ReactiveSet` are Vue's own. The others are built on `@re-runes/core` and reach Vue through
// the bridge (see bridge.ts): they last as long as the component that made them, or for ever
// when made at module level.
import { reactive } from 'vue';
import * as core from '@re-runes/core/reactivity';
import { snapshot } from '@re-runes/core';
import { bridged, bridgedParams, bridgeOwner, bridgeRead } from './bridge';

export type { PersistedOptions, SearchParamOptions } from '@re-runes/core/reactivity';

/** A `Map` that Vue follows. */
export class ReactiveMap<K, V> extends Map<K, V> {
  constructor(entries?: Iterable<readonly [K, V]> | null) {
    super(entries);
    return reactive(this) as this;
  }
}

/** A `Set` that Vue follows. */
export class ReactiveSet<T> extends Set<T> {
  constructor(values?: Iterable<T> | null) {
    super(values);
    return reactive(this) as this;
  }
}

/** A `Date` that Vue follows. */
export class ReactiveDate extends core.ReactiveDate {
  constructor(...args: ConstructorParameters<typeof Date>) {
    super(...(args as unknown as []));
    return bridged(bridgeOwner(this), () => this.getTime(), (key) => typeof key === 'string' && key.startsWith('set'));
  }
}

/** A `URLSearchParams` that Vue follows. */
export class ReactiveURLSearchParams extends core.ReactiveURLSearchParams {
  constructor(init?: ConstructorParameters<typeof URLSearchParams>[0]) {
    super(init);
    return bridgedParams(bridgeOwner(this));
  }
}

/** A `URL` that Vue follows, `searchParams` included. */
export class ReactiveURL extends core.ReactiveURL {
  constructor(url: string | URL, base?: string | URL) {
    super(url, base);
    return bridged(bridgeOwner(this), () => this.href);
  }
}

const follow = <T extends { current: unknown }>(value: T): T =>
  bridged(bridgeOwner(value), () => snapshot(value.current), (key) => key !== 'current' && key !== 'toString');

/** State kept in `localStorage` or `sessionStorage` under `key`. */
export class Persisted<T> extends core.Persisted<T> {
  constructor(...args: ConstructorParameters<typeof core.Persisted<T>>) {
    super(...args);
    return follow(this);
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
  return follow(core.entryState(name, initial));
}

/** A value in the URL's search parameters. */
export class SearchParam<T> extends core.SearchParam<T> {
  constructor(...args: ConstructorParameters<typeof core.SearchParam<T>>) {
    super(...args);
    return follow(this);
  }
}

export function searchParam(name: string, options?: core.SearchParamOptions<string>): SearchParam<string>;
export function searchParam<T>(name: string, options: core.SearchParamOptions<T> & { default: T; parse: (text: string) => T }): SearchParam<T>;
export function searchParam<T>(name: string, options?: core.SearchParamOptions<T>): SearchParam<T> {
  return new SearchParam<T>(name, options);
}

/** Whether a media query matches, followed while its component lives. */
export class MediaQuery extends core.MediaQuery {
  constructor(query: string, fallback?: boolean) {
    super(query, fallback);
    return follow(this);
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
  return () => void bridgeRead(owner, 'all', read);
}
