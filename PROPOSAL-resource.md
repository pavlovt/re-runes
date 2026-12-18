# Proposal: `resource`, server data as state

Status: approved 2026-12-18, implemented (written against 0.11.4).

## Why

Server data is the one common job that needs a second library. With TanStack Query an app sets up a client, a provider, keys and `queryOptions` before the first fetch, and `createQuery` exists only for React. The idea here is a small built-in for the common case: a fetch that follows state, with a cache, in core, so that React, Vue and Angular get the same thing.

It does not replace TanStack Query. The list of what it leaves out is under [Not in scope](#not-in-scope), and `@re-runes/react/query` stays.

This reverses the "Not planned" entry for data loading in ROADMAP.md. `await` in `$derived` stays not planned.

## What users write

A plain function, as `persisted` and `createSubscriber` are, not a `$` rune: it needs nothing from the transform.

```ts file=todos.rune.ts
import { $state } from '@re-runes/react';
import { resource } from '@re-runes/react/reactivity';
import { fetchTodos } from './api';

export const filter = $state({ status: 'all' as 'all' | 'open' });

export const todos = resource(
  () => filter.status,
  (status, { signal }) => fetchTodos(status, signal),
);
```

```tsx file=todo-list.tsx
import { filter, todos } from './todos.rune';

export function TodoList() {
  if (todos.loading && !todos.current) return <p>loading</p>;
  if (todos.error) return <p>failed <button onClick={() => todos.refetch()}>retry</button></p>;
  return <ul>{todos.current?.map((todo) => <li key={todo.id}>{todo.title}</li>)}</ul>;
}
```

There is no client, no provider and no key. A resource in a rune file is shared by every component that reads it; one made with `useFactory` belongs to its component.

## API

```ts
function resource<T>(fetcher: (context: { signal: AbortSignal }) => Promise<T>, options?): Resource<T>;
function resource<S, T>(
  source: () => S,
  fetcher: (source: S, context: { signal: AbortSignal }) => Promise<T>,
  options?,
): Resource<T>;
```

**Two forms.**

- With a `source`, only the source is tracked, and its value is the cache key. This is the form to prefer. A source that gives `undefined`, `null` or `false` means "do not fetch yet", which covers `enabled`.
- With a fetcher alone, state that the fetcher reads before its first `await` is tracked, and there is one cache slot. It is the short form for a fetch with no arguments or one that needs no cache.

**The result** follows the names of `persisted` and of `resource` in runed, the Svelte utility library:

| Member | What it is |
|---|---|
| `current` | The data, or `undefined` (or `initial`) before the first answer. Held raw, as `$state.raw`. |
| `loading` | A request is running. |
| `error` | What the last request threw, cleared by the next good answer. Reading `current` never throws. |
| `refetch()` | Fetches again for the current source. Returns the promise. |
| `set(value)` | Writes `current` for the current source, for an optimistic update or a server's answer to a write. |
| `invalidate()` | Marks every cached entry stale. The current one is fetched again if something reads it. |

**Options.**

| Option | Default | What it does |
|---|---|---|
| `initial` | `undefined` | `current` before the first answer, and on the server. |
| `staleTime` | `0` | For how long a cached entry is shown without a new fetch. |
| `keepPrevious` | `false` | Show the previous source's data while the new source loads. |
| `max` | `50` | How many source values are cached; the least recently used go first. |
| `refetchOnFocus` | `false` | Fetch again when the tab is shown again or the network returns, if stale. |

## Rules

- **Lazy.** Nothing is fetched until something reads the resource (a component, a `$derived`, an `$effect`). This differs from `createQuery`, which fetches at module level. It is built on `WatchedSignal`, as `createSubscriber` is.
- **Lifetime.** As `createQuery`: owned by the component or effect that creates it, or else by the module. When the last reader goes, the running request is aborted and the cache is kept.
- **A change of source** aborts the running request and shows the cached entry for the new value at once if there is one, fetching again behind it when it is stale. With no entry, `current` is `initial` unless `keepPrevious` is set.
- **Races.** Only the answer of the newest request for a source value is kept. The `signal` is `getAbortSignal`'s; a fetcher that ignores it is still safe.
- **One request per source value** at a time within a resource. Two resources do not share a cache; share the resource itself.
- **The cache key** is the source value as a plain copy (`snapshot`), in stable JSON. A source that cannot be turned into JSON throws in development, naming the resource.
- **A failed refetch** keeps the data that was there and sets `error`.
- **Writes** need no new primitive: an async function that sends, then calls `todos.set(...)` or `todos.refetch()`.

## Server rendering

As built: per instance, with no globals and no request-scoped storage.

- **Reading never fetches on the server.** `current` is `initial` and `loading` is `true`, or the answer that `load()` or `hydrate` gave, with `loading` `false`. While hydrating, a resource shows the same, so the HTML matches, and fetches after the mount. This is what `MediaQuery` and `persisted` do, with the same `isHydrating` check.
- **`load(): Promise<T | undefined>`** fetches for the current source value in any environment, including the server, keeps the answer as a seeded entry, and gives the data (`undefined` for an idle source or a failure, which goes to `error`; it never rejects). A loader or a Server Component awaits it before rendering.
- **`dehydrate(): { key, data } | undefined`** is the answer for the current source value as plain data. The app carries it to the page in the framework's way (a prop in Next.js, the Nuxt payload, Angular's `TransferState`, JSON in a script tag with `<` escaped).
- **The `hydrate` option** takes what `dehydrate()` gave. It seeds a fresh entry for the first source value, shown while hydrating, and fresh for the first start whatever `staleTime` is, so a hydrated resource makes no request until the source changes or `refetch` or `invalidate` is called. A key for another source value is ignored, with a development warning that names the resource. `initial` is a plain entry, fresh only within `staleTime`.
- **Shared (module-level) resources stay browser-only.** Module state is shared by every request, and `guard.ts` refuses a write to it while rendering, so `load()` on one in a Server Component throws. A module-level resource loaded in a loader or a route handler is not detected, and the docs say never to do it. Make the resource for the request instead (a Server Component, a loader).
- **A Server Component may make one**, so the check "new state while rendering" is skipped for a resource on the server; on the client it still applies.
- **Vue and Angular:** a source that reads the framework's state is followed through Vue's `watch` and Angular's `createWatch`, in a scope of its own.

## Not in scope

Infinite and paged queries, retries with backoff, polling as an option (it is a recipe with `$effect`), a mutation object with its own `pending` state, rollback of an optimistic update, offline and a persisted cache, Suspense and transitions, fetching on the server for shared resources, a cache shared between resources by key, and a devtools panel of its own. An app that needs one of these uses TanStack Query, and the docs will say so.

## Steps

One commit per step, version 0.12.0 with the first (new public API before 1.0).

1. **Core, one slot.** `packages/core/src/resource.ts`: both forms without the cache; tracking, abort, races, `loading`, `error`, `refetch`, `set`, `initial`, lifetime, lazy start, the server and hydration rule. First check how `persisted` reaches the Vue and Angular bridges, since `resource` goes the same way.
   Done when: core unit tests for each rule above; React tests with StrictMode, React Compiler and hydration; a type test.
2. **Cache.** Entries per source value, `staleTime`, `max`, `keepPrevious`, `invalidate`, one request per value, `refetchOnFocus`.
   Done when: unit tests with fake timers for each option; a test that going back to an earlier source shows its data in the same render.
3. **Frameworks and docs.** Exports from the three packages; a test in each example app (Vite, Vue, Angular) in the browser; `docs/resource.md`; a "which one" section at the top of `docs/tanstack-query.md`; rows in `docs/comparison.md`; the ROADMAP entry; changelogs.
   Done when: the example tests pass in CI for the three frameworks.

Size: about 200 lines for step 1 and 300 for step 2, plus tests. Roughly one new source file, three export lines and the docs.

## Decisions needed

1. **Shape:** a plain `resource()` function (proposed), or a `$resource` rune through the three transforms. The rune would read as part of the language but adds transform work and gains nothing at run time.
2. **`keepPrevious` default:** `false` (proposed, as TanStack Query: never show data for another filter), or `true` (as runed: no flash of the loading state).
3. **Server scope of the first version:** no fetch on the server plus `initial` (proposed), or wait until shared resources can render on the server too, which is the months-long part.
4. **Mutations:** nothing in the first version (proposed), or a small `action(fn)` with `pending` and `error`.
