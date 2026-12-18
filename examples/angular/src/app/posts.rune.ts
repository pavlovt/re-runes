// Server data as state: the key follows shared state, and answers are kept per filter.
import { $state } from '@re-runes/angular';
import { resource } from '@re-runes/angular/reactivity';

export type Post = { id: number; title: string; done: boolean };

const posts: Post[] = [
  { id: 1, title: 'Write', done: false },
  { id: 2, title: 'Test', done: true },
];

declare global {
  interface Window {
    resourceFetches?: number;
  }
}

// A server kept in memory, with a short delay. It is asked in the browser only: a resource does not fetch on the server.
async function fetchPosts(status: 'all' | 'open', _signal: AbortSignal): Promise<Post[]> {
  window.resourceFetches = (window.resourceFetches ?? 0) + 1;
  await new Promise((resolve) => setTimeout(resolve, 20));
  return structuredClone(status === 'open' ? posts.filter((post) => !post.done) : posts);
}

export const filter = $state({ status: 'all' as 'all' | 'open' });

export const list = resource(() => filter.status, (status, { signal }) => fetchPosts(status, signal), { staleTime: 5000 });
