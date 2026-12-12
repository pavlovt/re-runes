// A stand-in for next/navigation in the tests: the URL is the jsdom location, and
// a change re-renders every user of the hooks, as the router does.
import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const notify = () => listeners.forEach((fn) => fn());

export const calls: string[] = [];

export function useSearchParams() {
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => '');
  return new URLSearchParams(search);
}

export function usePathname() {
  return useSyncExternalStore(subscribe, () => window.location.pathname, () => '/');
}

export function useRouter() {
  const go = (kind: string, href: string) => {
    calls.push(`${kind} ${href}`);
    window.history[kind === 'push' ? 'pushState' : 'replaceState'](null, '', href);
    notify();
  };
  return { push: (href: string) => go('push', href), replace: (href: string) => go('replace', href) };
}
