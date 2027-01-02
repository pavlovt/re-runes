# @re-runes/core

## 0.22.0

### Minor Changes

- a7b4d17: A component that reads `record[id]`, `map.get(id)`, `map.has(id)` or `set.has(id)` by a key that it knows from the start (a prop, a field of one, a constant, or a variable of its body) renders for a change of that key alone, and no longer for any change of the object or the map.
- 209fcc5: `ensure()` of a resource gives a fresh answer as it is, or waits for the request that runs, and sends one only if there is neither. `load()` always sends one, as before.
  
  `refetch()` gives the answer, and waits for the newest request if a later one replaced its own. `load()` and `refetch()` no longer wait for a request that was replaced and whose fetcher does not listen to its `signal`.
- 4722907: A `keyed` family has `keys()`, and `delete(key)` to forget one resource.
- d96ab7d: `persisted`: `tabs: false` keeps the page's own value whatever another tab writes, `storage` also takes an object with `getItem`, `setItem` and `removeItem` (a cookie, for example), and `flush()` writes a waiting change now.
- 2a4274f: `resource`: `previous` says that `current` is still the data of another source value (with `keepPrevious`), so a list can be dimmed while another filter loads. `patch(fn)` is an `update()` that also writes before the first answer and leaves a running request alone. `refetchInterval` asks again every so many milliseconds while something reads the resource, not in a hidden tab. `resourceGroup(name, { onError })` hears each failed request of its members, for one place for messages. `pages` has `moreError`, what the last `more()` threw.
- 3981bb6: `testAsBrowser()` of `@re-runes/core/testing` lets a test in plain Node, with no `document`, run as in a browser: a `resource` shows each answer and each write, readers start it, and `persisted` keeps its value. It throws when `NODE_ENV` is `production`.

### Patch Changes

- 3386dea: `keyed`: a resource that the family let go of while a component still had it is the one of its key again when it is asked for. Before, a second one was made, which sent the request once more.
- 983a82f: An object with large plain data in it, which a function gives to a component, is no longer gone through on each render: the lists in it are looked through for state once, and an object that `$state.raw` holds is too.
- 3a18867: An edit of a rune file that holds state reloads the page in the Vite dev server. It used to empty the state and leave the page as it was. A rune file with only functions and classes is updated as before.
- d3bc258: State that is read by a computed key: a component no longer throws when a function declaration that reads the state is called above the line that makes the key, or when a key beside another is a `bigint`. `map['get'](key)` beside `map.get(key)` is followed too, and keys that only thrown-away renders asked for are dropped again.
- 60d1e8b: `useFactory(create, [values])` makes a new instance in the render in which one of the values changes, so that a resource in it follows a prop or the value of a hook. `useKeepPrevious(family.of(key))` shows the answer of the key before while a new key of `keyed` has none.

## 0.21.0

### Minor Changes

- 81dff2b: A client of `bindResource` or `bindPages` may have `isOld(call, at)`: whether the answer of a call, asked for at `at`, is old. With it an answer that the client dropped while nothing read the resource is shown with `loading: true` from the first render, where it was `false` and then `true`. It is optional: a client without it works as before.
- b180e1e: Two options for server data:
  
  - `refetchOnReconnect` of `resource` and `pages`: a stale answer is fetched again when the network returns, and not when the tab is shown. `refetchOnFocus` still does both, unless `refetchOnReconnect` is `false`.
  - `max: 0` of `keyed` keeps no resource that nothing reads: one goes with its last reader, so a list starts at its first page each time it is opened. `0` was taken as `1`. In Vue and Angular, where nothing says that a reader has gone, it drops only what was never read.
- 766bc0d: React: a write to state in a timer or after an `await` no longer starts an unfinished transition over. If the render of a route change caused such a write, the transition started over again and again until React forced it after about 5 seconds. React now gives a write the priority of a `setState` in the same place: at once in an event or `flushSync`, and in a task of its own anywhere else (a timer, a promise, a `useEffect`, a `WebSocket` or an observer). What an app or its tests can see of it: after such a write the page changes in the next task, together with any `setState` beside it, and not in the next microtask; two such writes with only an `await` between them can come in one render; and a later `flushSync(() => {})` no longer brings it forward (a write inside `flushSync` is rendered at once, as before). A test without `act` that looks at the page before that has to wait: use `act`, `findBy` or `waitFor`.

### Patch Changes

- 3371b8c: Fixes found in ports of three apps:
  
  - `resource`: `load()` gives its answer also when the last reader leaves while it runs, and `invalidate()` during a `load()` that nothing reads marks its answer stale.
  - `resource`: `load()` and `refetch()` send a request also when they move the source to an answer that is kept and fresh.
  - `resource`: no false "does not follow that state" warning for state that only the source reads.
  - `persisted`: a value is written again after `localStorage.clear()`.
  - React: a parameter with a default after an optional one no longer compiles to invalid TypeScript.
- 0c8eaa3: Two fixes found by attacking a ported app:
  
  - React: with React Compiler, or a `useMemo` around the call, a component that calls `family.of(id)` or a function of a rune file with another argument follows what the new call read, also under StrictMode and when the component sets state while it renders. It went on following the old one, so a new member of a family stayed loading.
  - `keyed`: more keys than `max` in a first render that takes longer than a second are one request each. Some were asked for twice.
- 1e6eb83: More fixes found in ports of three apps:
  
  - React: a component follows a family of `keyed` that is held in an object or a list, given by a function, or made by `useFactory`. It stayed at `loading` for ever.
  - React: with React Compiler, a component that calls one function twice still follows both calls when the argument of one changes. What it calls stays the same function or client while nothing that it read has changed.
  - React: an imported constant is left as it is written, so React Compiler accepts it in a `case`, as a computed key, as a default in a destructuring and in a `useMemo`.
  - An imported object that refuses a symbol as a key, such as Vitest's stand-in for a CSS module or a mocked module, no longer breaks the render.
  - A reader that comes while a `load()` runs joins its request, also when the client had dropped the kept answer before. It made two requests. For this, `follow` runs during a `load()` in the browser too.
  - React: a render no longer goes through a large `$state.raw` list behind a function when it did not change.
- 57959f5: A `Resource<User>` is a `Resource<unknown>` again, and a `Pages<User>` a `Pages<unknown>`, as before 0.20: a component or a function that takes any resource type checks. Nothing changes at run time.

## 0.20.1

### Patch Changes

- 2ec19a4: `load()` of a resource that `clear()` cuts off no longer gives what was asked for after it, so a caller from before a sign-out does not get the next user's answer. It gives `undefined`, and `load({ throw: true })` rejects with an `AbortError`.

## 0.20.0

### Minor Changes

- 65080ed: `pages` is a resource for a list that grows page by page. `pages(source, fetcher, { next })` gives the pages so far as `current`, and `more()`, `hasMore` and `loadingMore`. `next` is given the last page, the source value and the pages so far, for an API that takes an offset. Each source value keeps its own list, `update()` reaches every page, and a refetch asks for the pages that are shown in order. With `all: true` every request reads to the end. `bindPages(client)` is the same for an HTTP client, where `next` gives the call of the next page.
  
  `keyed` makes a resource for each key: `const userOf = keyed((id: string) => resource(() => id, fetchUser))`, and `userOf.of(props.id).current` in a component. `of` is no hook and may be called while a component renders. Two components with one key share one request, and a new key never shows the data of the one before. `get(key)` and `values()` are for writes. The function may give a `resource`, a bound one, or `pages`.
  
  An app that uses `resource` alone ships neither.

## 0.19.0

### Minor Changes

- 39cec12: A rune file for several frameworks can use another package's entry for re-runes. `import { bind } from 'torioki/re-runes'` is read as `torioki/re-runes/react`, `torioki/re-runes/vue` or `torioki/re-runes/angular`, whichever framework the app has, as `@re-runes/core/runes` is read as the app's own package. It holds for every `<package>/re-runes`; a relative path is left alone. With torioki it needs 0.31 or later.

### Patch Changes

- 7cdbe59: A value that is read through `createSubscriber` is followed when it sits in a `$state.raw` field of a class. In React `start` never ran for it, so a query or an action of torioki in a class field kept its first value on the page. It holds for a read of the field, of a `$derived` field, of a getter and of a method, for an instance of a component and of a module, and for any plain object with getters in such a field, such as what a factory made. An `$effect` in the class that only reads the value is no longer needed.

## 0.18.0

### Minor Changes

- 97031a7: `resource`: `load({ throw: true })` rejects with what the request threw, so that a loader or a Server Component can log a failed request, answer with an error page, or tell it from an idle source. On the server `error` shows nothing after a failed `load()` (the HTML has to match what the browser shows while it hydrates), and `load()` without the option still gives `undefined` and never rejects. The type of the option is `ResourceLoadOptions`.
- 1e2373d: `ReactiveValue` is exported from the `reactivity` entry of every package: a value read from outside, with `current`, a listener that runs only while something follows it, and a fallback for the server. It is what `MediaQuery` and the window values are built on. `ReactiveMap` has `getOrInsert` and `getOrInsertComputed` on every engine and in its types, also where the engine's `Map` has none yet.

## 0.17.2

### Patch Changes

- d60d615: Devtools: jumping to a state with an array of more than about 100,000 items no longer throws a `RangeError`.

## 0.17.1

### Patch Changes

- 04390f9: Vite: a shared rune file in a workspace package without the framework builds when it imports nothing from `@re-runes/core/runes` itself, such as one that only does `export const shop = new Shop()`. The package that the compiler imports for it is now looked up from the app for every file of the project (pnpm).

## 0.17.0

### Minor Changes

- 2de8998: A resource bound to an HTTP client. `bindResource(client)` gives a `resource` whose source gives the call and that has no fetcher: `export const resource = bindResource(fetchClient({ baseURL: '/api' }))`, and then `resource<Todo[]>(() => ({ url: '/todos', query: { done: filter.done } }))`. `fetchClient(options)` is the client for plain `fetch`, with an `HttpError` for an answer that is not ok. A client is an object with `send(call, { signal })`, so axios, ky and others fit in a few lines, and [torioki](https://pavlovt.github.io/projects/torioki/docs/re-runes/) builds its `bind(api)` on it.
  
  `follow`, a new option of `resource`: a function that runs while something reads the resource, to hear what makes its answers old (the cache of a client, a WebSocket, a `BroadcastChannel`) and call `invalidate()`, `set()` or `update()`.
  
  React: the plugin compiles a component that reads a bound resource wherever the resource was made. A plain file that calls `bindResource`, or that imports another package's entry for re-runes (as `torioki/re-runes/react`), is followed like a barrel to a rune file.

## 0.16.0

### Minor Changes

- 7801c8c: One rune file for React, Vue and Angular: import from `@re-runes/core/runes`, `@re-runes/core/runes/reactivity` and `@re-runes/core/runes/reactivity/window`, and the plugin or builder of each app reads the import as one of its own package. A store that several apps share is no longer written once for each. It holds what all three packages have.
  
  An app of React or Angular that is bundled with esbuild or webpack and uses `ReactiveMap` and no `persisted` is about 1.1 kB (gzip) smaller.
- 525bda4: `resource.begin()` and `resourceGroup.begin()` give a write its place in the order before its request is sent. `set()` of what they give writes the answer and returns `true`, or writes nothing and returns `false` when a write that began later has written, or when the resource or its group was cleared since. The late answer of an older mutation no longer replaces a newer one, and the answer for a user who has left is not shown to the next.
- 08c9e5c: `resourceGroup(name, { clearOnRestore, tabs })`: `clearOnRestore: true` clears the group when the browser shows the page again from its back/forward cache, and `tabs: 'my-app/visitor'` passes each `clear()` of the group on to the groups with that name in the other tabs of the origin. Without them nothing changes.
- 989320f: `resource(fetcher, { when: () => router.path === '/cart' })`: a resource that asks only while `when` gives `true`. Meanwhile the kept answer shows and can be written, with no `for`. It takes the place of a source made up for a query without variables, which a resource of a module needs in Vue and Angular, where it is followed for ever once it was read.

### Patch Changes

- 9fbdab5: Deep `$state` in React and Angular is made and first read in about 40 % less time.

## 0.15.0

### Minor Changes

- d861e55: Clean-ups of the public API before 1.0, which can break code that used what no page named:
  
  - React: `@re-runes/react/devtools` exports `devtools` and `DevtoolsOptions` alone, no longer `applyState`, `connectDevtools` and `DevtoolsState`.
  - React: the ESLint rule `re-runes/no-shared-call-in-render`, which has reported nothing since 0.2.0, is removed. Take it out of a config that names it.
  - Vue: the entry that server builds import is now `@re-runes/vue/internal/guarded`, no longer `@re-runes/vue/guarded`. Build the server code again.
  - Vue: `@re-runes/vue/vite` no longer exports the type `ReRunesPlugin`. Its plugin is typed as `{ name: string }[]`.
  - `Persisted` no longer shows `reload()` or takes a function as its key, and `ReactiveURLSearchParams` no longer has the static `attach` and `follow`.
  - React and Vue: the Vite plugin is typed as a list of plugins (`{ name: string }[]`). It goes into `plugins` as before.
  
  `searchParam` of Vue and `useSearchParam` of React take `{ default: null }` in TypeScript, as the documentation says.
- c4c1396: A component now updates for a change inside an object key of a `ReactiveMap`, as it does for a value of it or an item of a `ReactiveSet`.
  
  **This can break code.** In a render, `keys()`, `entries()`, `forEach` and iteration now give an object key as a read-only snapshot, as they give a value, so a handler that writes to a key it took from a render (`[...map.keys()].map((p) => <button onClick={() => p.n++}>)`) now throws. In the handler, take the key from the map again, or use the state itself. In the same way, an effect that iterates entries runs again for a change inside a key, and one that writes to the keys it iterates must iterate `keys()`.
  
  In Angular, what reads such a map runs again for a change inside an object key too. There an effect that writes into a key of a map it reads runs without end, also when it iterates `keys()`: read the map inside `untrack`, and the effect then does not run again when the map changes.
  
  React: in the browser, a component without runes may write the state its own `useFactory` made while it renders. The warning for a plain `Map` or `Set` in state no longer names the React package in Vue and Angular.
- 14ecd7e: `resource.set(value, { for })` and `update(fn, { for })` write the answer of the source value that `for` names, and show it only if it is the current one. An answer that comes after the user went to another page no longer lands on that page. `for` is typed by what the source gives: `Resource` has a third type parameter for it, with a default, so an annotation such as `Resource<Todo[]>` compiles as before.
- 14ecd7e: `resourceGroup(name)` and the `groups` option of `resource`: a group invalidates or clears all of its members, so that a write or a sign-out does not list them by name. A group does not keep its members in memory, and has none on the server.
- 14ecd7e: `resource.update(fn)` changes a part of the answer that is kept, such as a price that the server pushed. Unlike `set()`, it does not make the answer fresh, and it lets a request that is running finish and replace it. Without an answer it does nothing.
- 3d8e47b: `searchParam` follows `history.pushState` and `replaceState` of a router, a link or your own code, in a browser with the Navigation API. Before, it followed only its own changes and Back and Forward.
- b134562: The `re-runes: ` warnings of the browser now reach the terminal of a Vite 5, 6 or 7 dev server too, when an AI coding assistant runs it, as Vite 8 does on its own. A production build has none of it.
  
  The Vite plugins of `@re-runes/react` and `@re-runes/vue` now return a list of two plugins. `plugins: [reRunes()]` works as before; code that reads `reRunes().name` or another property of the plugin must take the first item.

### Patch Changes

- bdbebec: `resource`: the request that `clear()` makes for what is still read is now sent in a microtask after the call, not inside it, and not at all if the last reader has gone by then. In React, going to another page and then calling `clear()` no longer sends a request for the page that was left, as long as React renders the next page at once: a route that changes in a transition, or later, still sends it. In Vue the same holds for a resource made in the page's `setup`. In Angular, and for a resource made at module level in Vue, the request is still sent.
  
  `current` and `loading` change at once, as before. A test that counts requests right after `clear()` has to wait for that microtask.
- 14ecd7e: `resource`: the request of `invalidate()` is sent in a microtask after the call, as that of `clear()` is. Several calls make one request, a `set()` that follows makes none, and nothing is sent if the last reader has gone by then. `loading` changes at once, as before. A test that counts requests right after `invalidate()` has to wait for that microtask.
- e619a20: A `$derived` that is assigned, such as a draft that a visitor types over (`let draft = $derived(search.label())`), loses the assigned value only when something that it read changes, as in Svelte.
  
  - **React.** Any change of a class instance, or of an object of a `$state` list used as a whole (`$derived(describe(todo))`), reset it, also of a field that it did not read. And another instance or item that gives the same value did not reset it; now it does.
  - **Angular.** Any change inside a `$state` object, a `ReactiveMap` or a `ReactiveSet` that it read reset it, also of another field or key.
  
  The compiled form of an assigned `$derived` changed: code that was compiled by an earlier version, such as a library that ships compiled output, has to be compiled again.
  
  A plain object that is not state is still told by the value that was read of it. In React, an object of a `$state` list that is used only through a function or another `$derived` of the component still counts as a whole. Both are in the docs, under "Overriding a derived value".
- 65ec38b: React: a `resource`, or another instance that runs while it is followed, in a `#private` rune field (`#list = $state.raw(resource(…))`) now starts when a component reads it through a getter, a method or a `$derived` field of the class. Before, it never started and `loading` stayed `true`. One that no component has read is still not started.
  
  In development, a component that reads a `resource`, `MediaQuery` or the like that it does not follow, such as one in a plain private field (`#list = resource(…)`), is now warned about. The warning no longer appears for an instance in an object that a factory made, which is followed.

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
