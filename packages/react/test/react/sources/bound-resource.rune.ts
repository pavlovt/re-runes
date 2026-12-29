import { $state } from '@re-runes/react';
import { bindResource, fetchClient } from '@re-runes/react/reactivity';

export const asked: string[] = [];
/** What marks the answers old, as a client that keeps them does after a write. */
export const olds = new Set<() => void>();

const client = fetchClient({
  baseURL: '/api',
  fetch: (async (url: RequestInfo | URL) => {
    asked.push(String(url));
    return Response.json({ at: String(url), n: asked.length });
  }) as typeof fetch,
});

/** The client is named once, here. */
export const resource = bindResource({
  ...client,
  follow(old) {
    olds.add(old);
    return () => olds.delete(old);
  },
});

export const filter = $state({ done: false });
export const todos = resource<{ at: string; n: number }>(() => ({ url: '/todos', query: { done: filter.done } }), {
  staleTime: Infinity,
});
