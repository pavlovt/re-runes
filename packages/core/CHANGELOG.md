# @re-runes/core

## 0.13.0

### Minor Changes

- 9096ee8: `resource` before the freeze. `current` is typed `T`, not `T | undefined`, when `initial` is given: `resource()` then returns `Resource<T, T>`; `Resource` has a second type parameter, the type of `current`, which defaults to `T | undefined`, so `Resource<T>` still compiles. The types use `NoInfer`, so TypeScript 5.4 or later. Breaking: a fetcher that rejects with `undefined` now sets `error` to an `Error` that says so, where it read as a success; `load()` gives `undefined` for it. Breaking: `load()` whose request a later `load()`, `refetch()` or change of source replaced now waits for the newest request and gives its data, where it gave `undefined` or older data. Documented, not changed: one version for `current`, `loading` and `error` (read `current` through a `$derived` to skip changes of `loading`), and `loading` with no reader is what the first reader will see, `true` with `error` after a failure.
- 086458b: Breaking: `resource` with a fetcher alone follows nothing. Before, in React and core, the state that the fetcher read before its first `await` was followed, but not after a start that found a fresh answer (`initial` with a `staleTime`, `hydrate`, or a reader that came back within `staleTime`), and never in Vue and Angular. Now a change of that state never fetches, in every framework, and in development the resource warns once that its fetcher read state. To move, give that state as the source: `resource((ctx) => fetchPage(page.n, ctx.signal))` becomes `resource(() => page.n, (n, { signal }) => fetchPage(n, signal))`. A fetcher alone that calls `getAbortSignal()` now fails with an error: use the `signal` of its context.
- 41fef39: `resource`: keys and the cache. A source value that has no JSON form (a `Map`, a `Set`, a function, a symbol, a `BigInt`) is refused in production and development; before, production gave it a key that other values shared, and a symbol was dropped silently in both. Values that JSON writes the same no longer share a key: `NaN`, `Infinity` and `null` are three keys, and so are `{ a: undefined }` and `{}`. The cache keys of source values that contain `undefined`, `NaN` or `Infinity` change, so a `dehydrate()` payload from an older server does not match a newer client for those values (the client fetches instead). New `clear()` drops every kept answer and the request that is running, and fetches again at once if something reads the resource; call it on sign-out, with the user's id in the source, so that the next user never finds the data of the last. `clear()` and `invalidate()` called while the last reader is going now fetch for a reader that comes in the same task.

### Patch Changes

- 6d5abd2: The errors that re-runes throws about a cache key that is not JSON (`resource()`), and about `devtools(state)` without state, now carry the original error as `cause`.

## 0.12.0

### Minor Changes

- 0bbd6f2: New: `resource()`, server data as state: a fetch that follows state, with a cache (`staleTime`, `max`, `keepPrevious`, `invalidate`, `refetchOnFocus`), `load()`, `dehydrate()` and a `hydrate` option so a page rendered on the server hydrates without a second request. Vue and Angular: a source that reads a ref or a signal is followed. ESLint: `resource` is a state factory. See docs/resource.md.

## 0.11.4

_This version was never published to npm. Its changes are in 0.12.0._

No changes in this release.

## 0.11.3

No changes in this release.

## 0.11.2

No changes in this release.

## 0.11.1

No changes in this release.

## 0.11.0

### Minor Changes

- c21a3f3: Vue and Angular: `entryState` (in `/reactivity`) and Redux DevTools (`@re-runes/vue/devtools`, `@re-runes/angular/devtools`) work. DevTools shows an object or an array made by `$state`, not a class instance. Core: `@re-runes/core/devtools` also exports `connectDevtools` and `applyState`, which the Vue version is built on; `devtools` behaves as before.

## 0.10.0

No changes in this release.

## 0.9.0

### Patch Changes

- 0ecf8b6: Fixes from an audit of the runtime (0.7.1 to 0.7.9):
  
  - Effects: a child effect that writes what its parent read now counts towards the loop limit, so such a loop throws instead of hanging. A cleanup that throws no longer stops the cleanup of the effect around it or of the root. A disposed effect that was already queued does not run. A `WatchedSignal` whose `start` or `stop` throws no longer breaks subscribing or unsubscribing. Disposing a group, and starting a deferred one, run in one batch.
  - Browser values: `screenLeft` and `screenTop` update only when they change, not on every frame. A second root or streamed boundary that hydrates against a value that something already listens to now gets the real value instead of staying on the fallback. On the server, no browser listener is started. A change to one `searchParam` wakes only the parameters whose own value changed, and `default: null` is kept as `null`.
  - `persisted`: an `undefined` initial value works (it removes the key), a change that was waiting when the key moved is written once, under the key it was made for, and `entryState` no longer writes to the previous history entry after a navigation.
  - `ReactiveSet`: the ES2025 set methods (`union`, `intersection` and so on) return snapshots during render, like the rest. The key signals of a reactive `Map` or `Set` are dropped when nothing listens.
  - `devtools`: a jump in time skips getters, a reset does not corrupt the initial state, a stopped connection sends nothing, and a state with a `BigInt` or a cycle no longer crashes the change check.
  - `$inspect.trace` closes its console group when a source throws, and `inspect` no longer needs `process` to be defined.
  - State: one object held in two places of a `$state` is one proxy (`state.a === state.b`), and a cycle works the same way. `Object.defineProperty` that turns an accessor into a value or changes an attribute is noticed, `length = null`, `false` or `''` on an array drops its items, and `Object.freeze(state)`, `Object.seal`, `preventExtensions` and `setPrototypeOf` throw a `TypeError` instead of breaking later reads. `$state.snapshot` copies `Date`, `RegExp`, `Map`, `Set` and typed arrays, registers an object before calling its `toJSON`, and is tracked for class instances. Plain cyclic data with no state inside is returned unchanged by the render view.
  - Memory: a state that wraps shared state no longer stays alive through it after the component is gone, and the signals of deleted keys are dropped.
  - Module bodies of `*.rune` files run outside any render, also when a bundler evaluates them in the middle of a server render (a Next.js case).
  - In development, a warning names the cause when two copies of core are loaded.

## 0.7.0

### Minor Changes

- Used by `@re-runes/angular` as well as `@re-runes/vue`. Nothing changes for `@re-runes/react`.
- Released together with `@re-runes/vue`, the new Vue package, which is built on this runtime. Nothing changes for `@re-runes/react`.

## 0.6.4

### Patch Changes

- First release as a package of its own. It holds the signal graph, the proxies for `$state`, effects and their owners, the request guard, and the reactive built-ins and devtools that `@re-runes/react` passes on as `./reactivity`, `./reactivity/window` and `./devtools`. It knows no framework. Apps use it through a framework package, not directly.
