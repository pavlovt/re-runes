---
"@re-runes/core": minor
"@re-runes/react": minor
"@re-runes/vue": minor
"@re-runes/angular": minor
---

Breaking: `resource` with a fetcher alone follows nothing. Before, in React and core, the state that the fetcher read before its first `await` was followed, but not after a start that found a fresh answer (`initial` with a `staleTime`, `hydrate`, or a reader that came back within `staleTime`), and never in Vue and Angular. Now a change of that state never fetches, in every framework, and in development the resource warns once that its fetcher read state. To move, give that state as the source: `resource((ctx) => fetchPage(page.n, ctx.signal))` becomes `resource(() => page.n, (n, { signal }) => fetchPage(n, signal))`. A fetcher alone that calls `getAbortSignal()` now fails with an error: use the `signal` of its context.
