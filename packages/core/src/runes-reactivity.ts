// `@re-runes/core/runes/reactivity`: what `reactivity` of all three packages has, for a rune file that
// is written once. See runes.ts. The classes that the functions give are types here, as `api.md` says.
import type * as real from './reactivity';
import { refused } from './refused';

export type {
  BoundPages,
  BoundResource,
  FetchCall,
  FetchClientOptions,
  Keyed,
  KeyedOptions,
  PageContext,
  PagesOptions,
  PersistedOptions, PersistedStorage,
  ResourceClient,
  ResourceContext,
  ResourceDehydrated,
  ResourceLoadOptions,
  ResourceGroupOptions,
  ResourceGroupWrite,
  ResourceIdle,
  ResourceOptions,
  ResourceWrite,
  SearchParamOptions,
} from './reactivity';

// Vue's are not core's, so what is promised is what a `Map` and a `Set` have.
export interface ReactiveMap<K, V> extends Map<K, V> {
  /** The value of `key`, set to `value` first when the key is new. On every engine. */
  getOrInsert(key: K, value: V): V;
  /** As `getOrInsert`, with a function that makes the value, called only for a new key. */
  getOrInsertComputed(key: K, make: (key: K) => V): V;
}
export interface ReactiveSet<T> extends Set<T> {}
export type ReactiveDate = real.ReactiveDate;
export type ReactiveURL = real.ReactiveURL;
export type ReactiveURLSearchParams = real.ReactiveURLSearchParams;
export type MediaQuery = real.MediaQuery;
export type ReactiveValue<T> = real.ReactiveValue<T>;
export type Persisted<T> = real.Persisted<T>;
export type Resource<T, Current extends T | undefined = T | undefined, Source = unknown> = real.Resource<T, Current, Source>;
export type Pages<P, Current extends P[] | undefined = P[] | undefined, Source = unknown> = real.Pages<P, Current, Source>;
export type ResourceGroup = real.ResourceGroup;
export type SearchParam<T> = real.SearchParam<T>;

export const ReactiveMap = /* @__PURE__ */ refused<new <K, V>(entries?: Iterable<readonly [K, V]> | null) => ReactiveMap<K, V>>('ReactiveMap');
export const ReactiveSet = /* @__PURE__ */ refused<new <T>(values?: Iterable<T> | null) => ReactiveSet<T>>('ReactiveSet');
export const ReactiveDate = /* @__PURE__ */ refused<typeof real.ReactiveDate>('ReactiveDate');
export const ReactiveURL = /* @__PURE__ */ refused<typeof real.ReactiveURL>('ReactiveURL');
export const ReactiveURLSearchParams = /* @__PURE__ */ refused<typeof real.ReactiveURLSearchParams>('ReactiveURLSearchParams');
export const MediaQuery = /* @__PURE__ */ refused<typeof real.MediaQuery>('MediaQuery');
export const ReactiveValue = /* @__PURE__ */ refused<typeof real.ReactiveValue>('ReactiveValue');
export const persisted = /* @__PURE__ */ refused<typeof real.persisted>('persisted');
export const resource = /* @__PURE__ */ refused<typeof real.resource>('resource');
export const bindResource = /* @__PURE__ */ refused<typeof real.bindResource>('bindResource');
export const pages = /* @__PURE__ */ refused<typeof real.pages>('pages');
export const bindPages = /* @__PURE__ */ refused<typeof real.bindPages>('bindPages');
export const keyed = /* @__PURE__ */ refused<typeof real.keyed>('keyed');
export const fetchClient = /* @__PURE__ */ refused<typeof real.fetchClient>('fetchClient');
export const HttpError = /* @__PURE__ */ refused<typeof real.HttpError>('HttpError');
export type HttpError = real.HttpError;
export const resourceGroup = /* @__PURE__ */ refused<typeof real.resourceGroup>('resourceGroup');
export const searchParam = /* @__PURE__ */ refused<typeof real.searchParam>('searchParam');
export const entryState = /* @__PURE__ */ refused<typeof real.entryState>('entryState');
export const createSubscriber = /* @__PURE__ */ refused<typeof real.createSubscriber>('createSubscriber');
