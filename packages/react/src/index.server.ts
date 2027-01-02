// `@re-runes/react` under the `react-server` condition. A Server Component renders once,
// so a factory is simply called.
import type { ReactNode } from 'react';
import type { StoreProviderProps } from './react/runes';

export * from './runes';

export function useFactory<T>(create: () => T, _deps?: readonly unknown[]): T {
  return create();
}

/** A Server Component renders once: there is nothing before. */
export function useKeepPrevious<R>(resource: R): R {
  return resource;
}

export type { StoreProviderProps };

// Context is for Client Components. A file marked 'use client' gets the real one.
export function createContextStore<P, T>(
  _create: (initial: P) => T,
): [Provider: (props: StoreProviderProps<P>) => ReactNode, useStore: () => T] {
  const refuse = (): never => {
    throw new Error(
      "re-runes: a context store is for Client Components: put 'use client' at the top of the " +
        'file that calls createContextStore.',
    );
  };
  return [refuse, refuse];
}
