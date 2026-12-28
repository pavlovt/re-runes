// The search parameter hook for the Next.js App Router. The router owns the URL,
// so a change goes through it, and server rendering sees the same value that the
// browser shows.

import { useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { readParam, writeParam, type SearchParamOptions } from '@re-runes/core';

export type { SearchParamOptions };

export interface UrlParam<T> {
  /** The value in the URL. */
  readonly current: T;
  /** Changes the URL. Not an assignment to `current`: React Compiler does not allow changing what a hook returns. */
  set(value: T): void;
}

/**
 * The change that has been asked of the router and has not landed yet. The router
 * makes it in a transition, so the address bar still has the old URL, and a second
 * change read from there would undo the first. Changes made before the microtask
 * runs are one navigation, which is a push if any of them is.
 */
interface Pending {
  pathname: string;
  search: string;
  push: boolean;
  /** The navigation has not been started yet. */
  queued: boolean;
  /** When this was last changed. */
  at: number;
  navigate: (url: string, push: boolean) => void;
}
let pending: Pending | null = null;
/** A navigation that is not heard of again in this time is taken to have been dropped. */
const LANDS_WITHIN = 3000;

const settled = (now: number) => {
  if (pending && !pending.queued && (pending.search === window.location.search || now - pending.at > LANDS_WITHIN)) {
    pending = null;
  }
};

/** The URL that the next change builds on. */
function base(pathname: string): string {
  settled(Date.now());
  return pending && pending.pathname === pathname ? pending.search : window.location.search;
}

function navigate(change: Pending) {
  change.queued = false;
  change.at = Date.now();
  change.navigate(`${change.pathname}${change.search}${window.location.hash}`, change.push);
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
export function useSearchParam(name: string, options: SearchParamOptions<string | null> & { default: null }): UrlParam<string | null>;
export function useSearchParam<T>(name: string, options?: SearchParamOptions<T>): UrlParam<T> {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const value = readParam(params.toString(), name, options);
  // Once the change has landed, the address bar is the truth again.
  useEffect(() => settled(Date.now()));
  const set = (next: T) => {
    const from = base(pathname);
    const search = writeParam(from, name, next, options);
    if (search === from) return;
    const push = options?.history === 'push';
    if (pending?.queued && pending.pathname === pathname) {
      pending.search = search;
      pending.push ||= push;
      pending.navigate = go;
      return;
    }
    const change: Pending = { pathname, search, push, queued: true, at: Date.now(), navigate: go };
    pending = change;
    queueMicrotask(() => navigate(change));
  };
  function go(url: string, push: boolean) {
    if (push) router.push(url, { scroll: false });
    else router.replace(url, { scroll: false });
  }
  return {
    get current() {
      return value;
    },
    set,
  };
}

if (typeof window !== 'undefined') {
  // Back and Forward come from the address bar, whatever was asked of the router.
  window.addEventListener('popstate', () => {
    pending = null;
  });
}
