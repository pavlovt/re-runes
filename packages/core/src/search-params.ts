// State kept in one search parameter of the page's URL, for pages without a
// router. `@re-runes/react/next/navigation` has the version for the Next.js App Router.

import { batch } from './graph';
import { navigationApi } from './navigation';
import { ReactiveValue } from './subscriber';

export interface SearchParamOptions<T> {
  /** What the page has while the parameter is missing. A value equal to it is left out of the URL. */
  default?: T;
  /** Turns the text of the URL into the value. Not called for a missing parameter. */
  parse?: (text: string) => T;
  /** Turns the value into text for the URL. Default `String`. */
  serialize?: (value: T) => string;
  /** Whether a change replaces the history entry (default) or adds one, for Back. */
  history?: 'replace' | 'push';
}

/** Reads `name` from a query string. */
export function readParam<T>(search: string, name: string, options: SearchParamOptions<T> = {}): T {
  const text = new URLSearchParams(search).get(name);
  const { default: fallback, parse } = options;
  if (text === null) return (fallback !== undefined ? fallback : (parse ? undefined : '')) as T;
  if (!parse) return text as T;
  try {
    return parse(text);
  } catch {
    // A hand-edited URL must not break the page.
    return fallback as T;
  }
}

/** The query string that `search` becomes when `name` is set to `value`. */
export function writeParam<T>(search: string, name: string, value: T, options: SearchParamOptions<T> = {}): string {
  const params = new URLSearchParams(search);
  const { default: fallback, serialize = String } = options;
  if (Object.is(value, fallback)) {
    params.delete(name);
  } else {
    const text = serialize(value);
    if (fallback !== undefined && fallback !== null && text === serialize(fallback)) params.delete(name);
    else params.set(name, text);
  }
  const next = params.toString();
  return next ? `?${next}` : '';
}

const CHANGED = 're-runes:searchparams';

/**
 * A value in the URL's search parameters: `current` reads it and assigning to it
 * changes the URL. Every `SearchParam` of the page, Back and Forward, and in a
 * browser with the Navigation API a router or a link that calls `pushState` or
 * `replaceState`, keep it in step. On the server and while hydrating it is `default`.
 */
export class SearchParam<T> extends ReactiveValue<T> {
  readonly #name: string;
  readonly #options: SearchParamOptions<T>;

  constructor(name: string, options: SearchParamOptions<T> = {}) {
    super(
      () => readParam(window.location.search, name, options),
      (update) => {
        // Every parameter hears of a change to the URL, but only one that changed its own wakes anyone.
        let last = readParam(window.location.search, name, options);
        const sync = () => {
          const next = readParam(window.location.search, name, options);
          if (Object.is(next, last)) return;
          last = next;
          update();
        };
        let stopped = false;
        // A router may change the entry while it commits, where React allows no updates.
        const later = () => queueMicrotask(() => stopped || sync());
        const api = navigationApi();
        window.addEventListener('popstate', sync);
        window.addEventListener(CHANGED, sync);
        api?.addEventListener('currententrychange', later);
        return () => {
          stopped = true;
          window.removeEventListener('popstate', sync);
          window.removeEventListener(CHANGED, sync);
          api?.removeEventListener('currententrychange', later);
        };
      },
      readParam('', name, options),
    );
    this.#name = name;
    this.#options = options;
  }

  override get current(): T {
    return super.current;
  }

  set current(next: T) {
    if (typeof document === 'undefined') {
      throw new Error(
        `re-runes: the search parameter "${this.#name}" cannot be set on the server. Change it in the browser, ` +
          'or link to a URL that has it.',
      );
    }
    const search = writeParam(window.location.search, this.#name, next, this.#options);
    if (search === window.location.search) return;
    // Not the path as text: one that begins with `//` would be read as a host.
    const target = new URL(window.location.href);
    target.search = search;
    const url = target.href;
    if (this.#options.history === 'push') window.history.pushState(window.history.state, '', url);
    else window.history.replaceState(window.history.state, '', url);
    batch(() => void window.dispatchEvent(new Event(CHANGED)));
  }
}

/**
 * State in the search parameter `name` of the URL, so that it survives a reload
 * and can be linked to: `searchParam('page', { default: 1, parse: Number })`.
 */
export function searchParam(name: string, options?: SearchParamOptions<string>): SearchParam<string>;
export function searchParam<T>(
  name: string,
  options: SearchParamOptions<T> & { default: T; parse: (text: string) => T },
): SearchParam<T>;
export function searchParam(
  name: string,
  options: SearchParamOptions<string | null> & { default: null },
): SearchParam<string | null>;
export function searchParam<T>(name: string, options?: SearchParamOptions<T>): SearchParam<T> {
  return new SearchParam(name, options);
}
