# @re-runes/core

## 0.14.0

### Minor Changes

- 179d3b5: The request guard on the server refuses more, from the audit of 0.13.0 (SEC-1, SEC-2).
  
  - State that a module body makes is now module state, whenever the body first runs. Before, a `.rune` module (React) or a lazy route (Angular) that was first evaluated while a request rendered made state that was not guarded: a later write in a render was allowed, and could show one user's data to another. `moduleStart` and `moduleEnd` mark the body, and `created()` counts what is made between them as shared. Breaking for code that wrote to such state during a render and was not refused.
  - Angular: the compiled output of every file that has a rune, or that imports `@re-runes/angular/reactivity`, now calls `moduleStart()` and `moduleEnd()` (from `@re-runes/angular/internal`). They have no effect in a browser build. A top-level `await` and a `for await` in such a file are supported: `moduleResume(await moduleWait(x))` (which also resumes the body when `x` rejects and the body catches it), so that the time spent waiting is not module code. The same for `.rune` files of React. Not covered: state made after an `await` inside an async function that the body calls (the waiting time is not module time): make it in the body. An `await` in a computed method key and `await using` in a top-level file are compile errors.
  - Angular: the mark of a request ends with the request. `provideRunesServer()` clears it when the injector of the request is destroyed, so a write to module state in a route handler or a later task, once the platform is destroyed, is allowed again.
  - `moduleStart` and `moduleEnd` take and return a value, and are safe to call from code that was compiled before, with no argument. `moduleWait` and `moduleResume` are new. A body that throws never reaches its end: the depth is set back to 0 by a microtask, so the code that runs after it in the same job counts as module code until then.
  - Module init code may write to start-up state: inside a module body the render check does not hold for writes (module init runs once per process). This is where the guard refuses less: a write is also allowed in the window after a body that throws, until the microtask that resets the depth.
  - `@re-runes/transform`: `Target.moduleMarkers` (default false) emits the markers for a whole file (never for a `script` of another file or a `component`).
- 6e77ea5: `resource`: four fixes. `dehydrate()` gives the answer of a fetch, of `load()`, of `set()` or of `hydrate`, and nothing that is only `initial`: before, a server that never fetched but had an `initial` sent `{ key, data: initial }`, and the client took it as the server's answer and made no first request. Breaking for a source that holds such a value: a `RegExp`, a `URLSearchParams`, an `Error`, and an object of a plain JS class that has no own data (`#` private fields, or accessors on the prototype only; an `ArrayBuffer` or a `WeakSet` too) is now refused in production and development, as a `Map` already was; before, all of them were written as `{}`, so two different values shared one cache key and one user's answer could show for another. Move to plain data in the source: `regex.source` and `regex.flags` for a `RegExp`, `params.toString()` for a `URLSearchParams`, `error.message` for an `Error`. Plain objects (also from another realm), arrays, a `Date`, an object with `toJSON`, an object with no prototype and a class instance with its own fields still work. Do not use an instance of a rune class as a source value as a whole: put the fields that matter into the source, as an object of those values. `max: NaN` is the default of 50 instead of a cache that is never trimmed. A `NaN` answer written again no longer tells readers that something changed.

### Patch Changes

- e4db387: Angular: deep state gives the same item however you get it. `list.indexOf(list[0])` and `includes` find the item, so `list.splice(list.indexOf(item), 1)` removes that item and not the last one. `find`, `filter`, `map`, `slice`, `at`, a `for` loop, `pop` or `splice`, and a getter that returns items give the item that `list[0]` gives, so a `computed` or an `OnPush` child that got an item from them now follows it. Assigning an item to a ref, another list or another object keeps it the same item, and a component class kept in state is not wrapped. A `push` in an effect no longer makes the effect run again when the array is at the top (`log = $state([])`); `state.log.push(x)` still does, because reading `state.log` follows `state`.
  
  Breaking: a method read from deep state is no longer bound to it. `const { push } = list; push(2)`, `const { inc } = state; inc()`, `[1, 2].forEach(state.inc)`, `setTimeout(state.tick)` and `@Input() onSave = state.save` used to work and now lose `this`. To move, call the method on the object, or bind it: `state.inc.bind(state)`.
  
  Core: state holds the object that a handle stands for, not the handle. A React handle from `useShown` (`new Proxy(live, {})`) that is stored in state is stored as `live`, so `state.x === handle` is false and `indexOf(handle)` finds it. State no longer keeps an identity for each version.
- 9c61aca: Two `persisted` with the same storage and key in one page now hear each other. A change that one writes is read by the other, as if it came from another tab, so the second one no longer shows an old value and no longer writes it back over the first. Also fixed: `searchParam` can be set on a page whose path begins with `//`, and `devicePixelRatio` no longer throws where `window.matchMedia` is missing.
- 04f4351: Devtools: a time-travel message with `__proto__` or inherited keys no longer writes them into the state. ESLint: an import from a module named `toString` no longer crashes the rule. Compiler: a spread argument to a rune, such as `$state(...a)`, is a clear error with a code frame and not a Babel TypeError.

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
