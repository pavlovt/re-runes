// The search parameter hook for the Next.js App Router. The router owns the URL,
// so a change goes through it, and server rendering sees the same value that the
// browser shows.

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { readParam, writeParam, type SearchParamOptions } from './search-params';

export type { SearchParamOptions };

export interface UrlParam<T> {
  /** The value in the URL. */
  readonly current: T;
  /** Changes the URL. Not an assignment to `current`: React Compiler does not allow changing what a hook returns. */
  set(value: T): void;
}

/**
 * The search parameter `name` of the current URL: `const page = useSearchParam('page',
 * { default: 1, parse: Number })`, read as `page.current` and changed with `page.set(2)`. A change goes through
 * `router.replace` (or `push`), without scrolling. In a Client Component, also
 * rendered on the server; the page must be rendered per request, or inside Suspense.
 */
export function useSearchParam(name: string, options?: SearchParamOptions<string>): UrlParam<string>;
export function useSearchParam<T>(
  name: string,
  options: SearchParamOptions<T> & { default: T; parse: (text: string) => T },
): UrlParam<T>;
export function useSearchParam<T>(name: string, options?: SearchParamOptions<T>): UrlParam<T> {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const value = readParam(params.toString(), name, options);
  const set = (next: T) => {
    // From the address bar, so that two changes in a row both stay.
    const search = writeParam(window.location.search, name, next, options);
    const url = `${pathname}${search}${window.location.hash}`;
    if (options?.history === 'push') router.push(url, { scroll: false });
    else router.replace(url, { scroll: false });
  };
  return {
    get current() {
      return value;
    },
    set,
  };
}
