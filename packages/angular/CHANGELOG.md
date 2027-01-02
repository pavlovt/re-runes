# @re-runes/angular

## 0.22.0

### Minor Changes

- 209fcc5: `ensure()` of a resource gives a fresh answer as it is, or waits for the request that runs, and sends one only if there is neither. `load()` always sends one, as before.
  
  `refetch()` gives the answer, and waits for the newest request if a later one replaced its own. `load()` and `refetch()` no longer wait for a request that was replaced and whose fetcher does not listen to its `signal`.
- 4722907: A `keyed` family has `keys()`, and `delete(key)` to forget one resource.
- d96ab7d: `persisted`: `tabs: false` keeps the page's own value whatever another tab writes, `storage` also takes an object with `getItem`, `setItem` and `removeItem` (a cookie, for example), and `flush()` writes a waiting change now.
- 2a4274f: `resource`: `previous` says that `current` is still the data of another source value (with `keepPrevious`), so a list can be dimmed while another filter loads. `patch(fn)` is an `update()` that also writes before the first answer and leaves a running request alone. `refetchInterval` asks again every so many milliseconds while something reads the resource, not in a hidden tab. `resourceGroup(name, { onError })` hears each failed request of its members, for one place for messages. `pages` has `moreError`, what the last `more()` threw.
- 3981bb6: `testAsBrowser()` of `@re-runes/core/testing` lets a test in plain Node, with no `document`, run as in a browser: a `resource` shows each answer and each write, readers start it, and `persisted` keeps its value. It throws when `NODE_ENV` is `production`.

### Patch Changes

- 3386dea: `keyed`: a resource that the family let go of while a component still had it is the one of its key again when it is asked for. Before, a second one was made, which sent the request once more.
- Updated dependencies [a7b4d17]
- Updated dependencies [209fcc5]
- Updated dependencies [4722907]
- Updated dependencies [3386dea]
- Updated dependencies [d96ab7d]
- Updated dependencies [983a82f]
- Updated dependencies [3a18867]
- Updated dependencies [2a4274f]
- Updated dependencies [d3bc258]
- Updated dependencies [3981bb6]
- Updated dependencies [60d1e8b]
  - @re-runes/core@0.22.0
  - @re-runes/transform@0.22.0

## 0.21.0

### Minor Changes

- 81dff2b: A client of `bindResource` or `bindPages` may have `isOld(call, at)`: whether the answer of a call, asked for at `at`, is old. With it an answer that the client dropped while nothing read the resource is shown with `loading: true` from the first render, where it was `false` and then `true`. It is optional: a client without it works as before.
- b180e1e: Two options for server data:
  
  - `refetchOnReconnect` of `resource` and `pages`: a stale answer is fetched again when the network returns, and not when the tab is shown. `refetchOnFocus` still does both, unless `refetchOnReconnect` is `false`.
  - `max: 0` of `keyed` keeps no resource that nothing reads: one goes with its last reader, so a list starts at its first page each time it is opened. `0` was taken as `1`. In Vue and Angular, where nothing says that a reader has gone, it drops only what was never read.

### Patch Changes

- Updated dependencies [3371b8c]
- Updated dependencies [0c8eaa3]
- Updated dependencies [1e6eb83]
- Updated dependencies [81dff2b]
- Updated dependencies [b180e1e]
- Updated dependencies [57959f5]
- Updated dependencies [766bc0d]
  - @re-runes/core@0.21.0
  - @re-runes/transform@0.21.0

## 0.20.1

### Patch Changes

- Updated dependencies [2ec19a4]
  - @re-runes/core@0.20.1
  - @re-runes/transform@0.20.1

## 0.20.0

### Minor Changes

- 65080ed: `pages` is a resource for a list that grows page by page. `pages(source, fetcher, { next })` gives the pages so far as `current`, and `more()`, `hasMore` and `loadingMore`. `next` is given the last page, the source value and the pages so far, for an API that takes an offset. Each source value keeps its own list, `update()` reaches every page, and a refetch asks for the pages that are shown in order. With `all: true` every request reads to the end. `bindPages(client)` is the same for an HTTP client, where `next` gives the call of the next page.
  
  `keyed` makes a resource for each key: `const userOf = keyed((id: string) => resource(() => id, fetchUser))`, and `userOf.of(props.id).current` in a component. `of` is no hook and may be called while a component renders. Two components with one key share one request, and a new key never shows the data of the one before. `get(key)` and `values()` are for writes. The function may give a `resource`, a bound one, or `pages`.
  
  An app that uses `resource` alone ships neither.

### Patch Changes

- Updated dependencies [65080ed]
  - @re-runes/core@0.20.0
  - @re-runes/transform@0.20.0

## 0.19.0

### Minor Changes

- 39cec12: A rune file for several frameworks can use another package's entry for re-runes. `import { bind } from 'torioki/re-runes'` is read as `torioki/re-runes/react`, `torioki/re-runes/vue` or `torioki/re-runes/angular`, whichever framework the app has, as `@re-runes/core/runes` is read as the app's own package. It holds for every `<package>/re-runes`; a relative path is left alone. With torioki it needs 0.31 or later.

### Patch Changes

- Updated dependencies [39cec12]
- Updated dependencies [7cdbe59]
  - @re-runes/core@0.19.0
  - @re-runes/transform@0.19.0

## 0.18.0

### Minor Changes

- ac44d62: `ng add @re-runes/angular` adds `provideRunesServer()` to the server config of an app that renders on a server, so that a write to shared state while a request renders is refused without a further step. It finds the file with `provideServerRendering(...)` from the `server` entry of the build, and when it does not recognise the config it changes nothing and prints the two lines to add. In development, a server that renders with no request guard warns once in the terminal.
- 1e2373d: `ReactiveValue` is exported from the `reactivity` entry of every package: a value read from outside, with `current`, a listener that runs only while something follows it, and a fallback for the server. It is what `MediaQuery` and the window values are built on. `ReactiveMap` has `getOrInsert` and `getOrInsertComputed` on every engine and in its types, also where the engine's `Map` has none yet.

### Patch Changes

- Updated dependencies [97031a7]
- Updated dependencies [1e2373d]
  - @re-runes/core@0.18.0
  - @re-runes/transform@0.18.0

## 0.17.2

### Patch Changes

- d60d615: `$inspect` at module level of a rune file logs. It threw NG0203 in a development build, because `afterRenderEffect` needs an injection context, so the module did not load.
- d60d615: `stop()` of `$effect.root` does what core does when one of its effects calls it. An effect whose own cleanup stops the root does not run once more, and the cleanup of a run that stops the root is run. In Vue, a cleanup that throws no longer leaves the later effects running in a development build (the first error is thrown when all are stopped), and the cleanup of the root runs untracked.
- Updated dependencies [d60d615]
- Updated dependencies [e7581aa]
  - @re-runes/core@0.17.2
  - @re-runes/transform@0.17.2

## 0.17.1

### Patch Changes

- Updated dependencies [04390f9]
  - @re-runes/core@0.17.1
  - @re-runes/transform@0.17.1

## 0.17.0

### Minor Changes

- 2de8998: A resource bound to an HTTP client. `bindResource(client)` gives a `resource` whose source gives the call and that has no fetcher: `export const resource = bindResource(fetchClient({ baseURL: '/api' }))`, and then `resource<Todo[]>(() => ({ url: '/todos', query: { done: filter.done } }))`. `fetchClient(options)` is the client for plain `fetch`, with an `HttpError` for an answer that is not ok. A client is an object with `send(call, { signal })`, so axios, ky and others fit in a few lines, and [torioki](https://pavlovt.github.io/projects/torioki/docs/re-runes/) builds its `bind(api)` on it.
  
  `follow`, a new option of `resource`: a function that runs while something reads the resource, to hear what makes its answers old (the cache of a client, a WebSocket, a `BroadcastChannel`) and call `invalidate()`, `set()` or `update()`.
  
  React: the plugin compiles a component that reads a bound resource wherever the resource was made. A plain file that calls `bindResource`, or that imports another package's entry for re-runes (as `torioki/re-runes/react`), is followed like a barrel to a rune file.

### Patch Changes

- Updated dependencies [2de8998]
  - @re-runes/core@0.17.0
  - @re-runes/transform@0.17.0

## 0.16.0

### Minor Changes

- 7801c8c: One rune file for React, Vue and Angular: import from `@re-runes/core/runes`, `@re-runes/core/runes/reactivity` and `@re-runes/core/runes/reactivity/window`, and the plugin or builder of each app reads the import as one of its own package. A store that several apps share is no longer written once for each. It holds what all three packages have.
  
  An app of React or Angular that is bundled with esbuild or webpack and uses `ReactiveMap` and no `persisted` is about 1.1 kB (gzip) smaller.
- 525bda4: `resource.begin()` and `resourceGroup.begin()` give a write its place in the order before its request is sent. `set()` of what they give writes the answer and returns `true`, or writes nothing and returns `false` when a write that began later has written, or when the resource or its group was cleared since. The late answer of an older mutation no longer replaces a newer one, and the answer for a user who has left is not shown to the next.
- 08c9e5c: `resourceGroup(name, { clearOnRestore, tabs })`: `clearOnRestore: true` clears the group when the browser shows the page again from its back/forward cache, and `tabs: 'my-app/visitor'` passes each `clear()` of the group on to the groups with that name in the other tabs of the origin. Without them nothing changes.
- 989320f: `resource(fetcher, { when: () => router.path === '/cart' })`: a resource that asks only while `when` gives `true`. Meanwhile the kept answer shows and can be written, with no `for`. It takes the place of a source made up for a query without variables, which a resource of a module needs in Vue and Angular, where it is followed for ever once it was read.

### Patch Changes

- 9fbdab5: Deep `$state` in React and Angular is made and first read in about 40 % less time.
- Updated dependencies [9fbdab5]
- Updated dependencies [7801c8c]
- Updated dependencies [525bda4]
- Updated dependencies [08c9e5c]
- Updated dependencies [989320f]
  - @re-runes/core@0.16.0
  - @re-runes/transform@0.16.0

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
- 02edfca: `stop()` of `$effect.root` now stops the effects first and then runs the root's own cleanup, as `@re-runes/react` and `@re-runes/core` do. Before, the root's cleanup ran first; change a cleanup that expects the effects to be still running.
  
  In Angular, `stop()` also runs once, goes on when a cleanup throws (the first error is thrown), and the effects that were made are stopped when the function of `$effect.root` throws.
- c4c1396: A component now updates for a change inside an object key of a `ReactiveMap`, as it does for a value of it or an item of a `ReactiveSet`.
  
  **This can break code.** In a render, `keys()`, `entries()`, `forEach` and iteration now give an object key as a read-only snapshot, as they give a value, so a handler that writes to a key it took from a render (`[...map.keys()].map((p) => <button onClick={() => p.n++}>)`) now throws. In the handler, take the key from the map again, or use the state itself. In the same way, an effect that iterates entries runs again for a change inside a key, and one that writes to the keys it iterates must iterate `keys()`.
  
  In Angular, what reads such a map runs again for a change inside an object key too. There an effect that writes into a key of a map it reads runs without end, also when it iterates `keys()`: read the map inside `untrack`, and the effect then does not run again when the map changes.
  
  React: in the browser, a component without runes may write the state its own `useFactory` made while it renders. The warning for a plain `Map` or `Set` in state no longer names the React package in Vue and Angular.
- 14ecd7e: `resource.set(value, { for })` and `update(fn, { for })` write the answer of the source value that `for` names, and show it only if it is the current one. An answer that comes after the user went to another page no longer lands on that page. `for` is typed by what the source gives: `Resource` has a third type parameter for it, with a default, so an annotation such as `Resource<Todo[]>` compiles as before.
- 14ecd7e: `resourceGroup(name)` and the `groups` option of `resource`: a group invalidates or clears all of its members, so that a write or a sign-out does not list them by name. A group does not keep its members in memory, and has none on the server.
- 14ecd7e: `resource.update(fn)` changes a part of the answer that is kept, such as a price that the server pushed. Unlike `set()`, it does not make the answer fresh, and it lets a request that is running finish and replace it. Without an answer it does nothing.
- 3d8e47b: `searchParam` follows `history.pushState` and `replaceState` of a router, a link or your own code, in a browser with the Navigation API. Before, it followed only its own changes and Back and Forward.

### Patch Changes

- 3cd1eb6: Angular: `ng add` can be run a second time, reads an `angular.json` with a byte order mark, and gives the dev server of a project whose `browser` build was migrated before the webpack builder. A `.d.mts` or `.d.cts` file is left as it is, like a `.d.ts`. The mistake of a file that was deleted no longer fails the builds after it. The compiler makes a source map only when one is read.
- bdbebec: `resource`: the request that `clear()` makes for what is still read is now sent in a microtask after the call, not inside it, and not at all if the last reader has gone by then. In React, going to another page and then calling `clear()` no longer sends a request for the page that was left, as long as React renders the next page at once: a route that changes in a transition, or later, still sends it. In Vue the same holds for a resource made in the page's `setup`. In Angular, and for a resource made at module level in Vue, the request is still sent.
  
  `current` and `loading` change at once, as before. A test that counts requests right after `clear()` has to wait for that microtask.
- 14ecd7e: `resource`: the request of `invalidate()` is sent in a microtask after the call, as that of `clear()` is. Several calls make one request, a `set()` that follows makes none, and nothing is sent if the last reader has gone by then. `loading` changes at once, as before. A test that counts requests right after `invalidate()` has to wait for that microtask.
- e619a20: A `$derived` that is assigned, such as a draft that a visitor types over (`let draft = $derived(search.label())`), loses the assigned value only when something that it read changes, as in Svelte.
  
  - **React.** Any change of a class instance, or of an object of a `$state` list used as a whole (`$derived(describe(todo))`), reset it, also of a field that it did not read. And another instance or item that gives the same value did not reset it; now it does.
  - **Angular.** Any change inside a `$state` object, a `ReactiveMap` or a `ReactiveSet` that it read reset it, also of another field or key.
  
  The compiled form of an assigned `$derived` changed: code that was compiled by an earlier version, such as a library that ships compiled output, has to be compiled again.
  
  A plain object that is not state is still told by the value that was read of it. In React, an object of a `$state` list that is used only through a function or another `$derived` of the component still counts as a whole. Both are in the docs, under "Overriding a derived value".
- 4307f6e: The `constructor` of a reactive built-in such as `ReactiveDate` is its class again, not a new bound function on each read. `new ReactiveDate()` and `new ReactiveDate(2024, 0)` type-check. Vue: `createContextStore` needs no argument for a store that takes none, and a plain `<script>` that only mentions a rune in a comment or a string is no longer a compile error.
- Updated dependencies [3cd1eb6]
- Updated dependencies [d861e55]
- Updated dependencies [bdbebec]
- Updated dependencies [14ecd7e]
- Updated dependencies [e619a20]
- Updated dependencies [f3e4b73]
- Updated dependencies [65ec38b]
- Updated dependencies [c4c1396]
- Updated dependencies [14ecd7e]
- Updated dependencies [14ecd7e]
- Updated dependencies [14ecd7e]
- Updated dependencies [3d8e47b]
- Updated dependencies [b134562]
  - @re-runes/transform@0.15.0
  - @re-runes/core@0.15.0

## 0.14.0

### Minor Changes

- 179d3b5: The request guard on the server refuses more, from the audit of 0.13.0 (SEC-1, SEC-2).
  
  - State that a module body makes is now module state, whenever the body first runs. Before, a `.rune` module (React) or a lazy route (Angular) that was first evaluated while a request rendered made state that was not guarded: a later write in a render was allowed, and could show one user's data to another. `moduleStart` and `moduleEnd` mark the body, and `created()` counts what is made between them as shared. Breaking for code that wrote to such state during a render and was not refused.
  - Angular: the compiled output of every file that has a rune, or that imports `@re-runes/angular/reactivity`, now calls `moduleStart()` and `moduleEnd()` (from `@re-runes/angular/internal`). They have no effect in a browser build. A top-level `await` and a `for await` in such a file are supported: `moduleResume(await moduleWait(x))` (which also resumes the body when `x` rejects and the body catches it), so that the time spent waiting is not module code. The same for `.rune` files of React. Not covered: state made after an `await` inside an async function that the body calls (the waiting time is not module time): make it in the body. An `await` in a computed method key and `await using` in a top-level file are compile errors.
  - Angular: the mark of a request ends with the request. `provideRunesServer()` clears it when the injector of the request is destroyed, so a write to module state in a route handler or a later task, once the platform is destroyed, is allowed again.
  - `moduleStart` and `moduleEnd` take and return a value, and are safe to call from code that was compiled before, with no argument. `moduleWait` and `moduleResume` are new. A body that throws never reaches its end: the depth is set back to 0 by a microtask, so the code that runs after it in the same job counts as module code until then.
  - Module init code may write to start-up state: inside a module body the render check does not hold for writes (module init runs once per process). This is where the guard refuses less: a write is also allowed in the window after a body that throws, until the microtask that resets the depth.
  - `@re-runes/transform`: `Target.moduleMarkers` (default false) emits the markers for a whole file (never for a `script` of another file or a `component`).
- 0fdb38a: A class field `$state` or `$state.raw` that reads a constructor parameter property is now a compile error, with a code frame. `count = $state(this.svc.start)` with `constructor(private svc: Svc) {}` is refused because whether it works depends on unrelated plain fields and on `useDefineForClassFields`. With `false` and no other field that has a value, it throws a TypeError when the class is made. With `true`, the Angular build fails with TS2729. With `false` and another field that has a value (`title = 'x'`), it happened to work, and now it is refused too. To fix it, use `inject()` (Angular), or set the field in the constructor body: `this.count = $state(this.svc.start)`. A `$derived` and a function that read it are not affected, as they run later.

### Patch Changes

- e4db387: Angular: deep state gives the same item however you get it. `list.indexOf(list[0])` and `includes` find the item, so `list.splice(list.indexOf(item), 1)` removes that item and not the last one. `find`, `filter`, `map`, `slice`, `at`, a `for` loop, `pop` or `splice`, and a getter that returns items give the item that `list[0]` gives, so a `computed` or an `OnPush` child that got an item from them now follows it. Assigning an item to a ref, another list or another object keeps it the same item, and a component class kept in state is not wrapped. A `push` in an effect no longer makes the effect run again when the array is at the top (`log = $state([])`); `state.log.push(x)` still does, because reading `state.log` follows `state`.
  
  Breaking: a method read from deep state is no longer bound to it. `const { push } = list; push(2)`, `const { inc } = state; inc()`, `[1, 2].forEach(state.inc)`, `setTimeout(state.tick)` and `@Input() onSave = state.save` used to work and now lose `this`. To move, call the method on the object, or bind it: `state.inc.bind(state)`.
  
  Core: state holds the object that a handle stands for, not the handle. A React handle from `useShown` (`new Proxy(live, {})`) that is stored in state is stored as `live`, so `state.x === handle` is false and `indexOf(handle)` finds it. State no longer keeps an identity for each version.
- 7331724: Angular: `$inspect(a, b).with((type, x: number, y: string) => ...)` now type checks, where it gave TS2345 and failed the build. A callback with fewer parameters than values, such as `.with((type) => ...)`, still type checks. A `const` local `$state<Foo | null>({ ... })` that is never assigned no longer gives TS2344. The cleanups of `$effect.root` and of the effects in it are no longer followed: a signal that only a cleanup reads does not run the effect again, and a `computed` that calls `stop()` does not follow what the cleanup reads. In `$effect.pre`, the signal that `getAbortSignal()` gave during the run is aborted before the cleanup runs.
- 93c1c6f: Angular: `$inspect` no longer logs, and the development warnings are off, in a browser production build that sets Angular's `ngDevMode` to false (the Angular CLI) or `process.env.NODE_ENV` to "production" (Vite, webpack). The check for development looked only at `process`, which a browser build does not have, so it said "development" there.
  
  Angular: `node --max-old-space-size=4096 ng build` (or any other V8 option, with its value as a separate argument or not) no longer fails with ERR_WORKER_INVALID_EXEC_ARGV. The workers that the hook makes now leave out the options that Node refuses in a worker, and the preload is never added twice.
- 8f13465: Fixes for repeated work and a leak in the Angular runtime, from the audit of 0.13.0 (NG-7, NG-8):
  
  - A value that Angular follows through the bridge (`ReactiveMap`, `ReactiveSet`, `persisted`, `searchParam`, `MediaQuery`, the window values) no longer makes a deep copy for each read. The copy is made once for each change. Before, 200 `get`s on a map of 200 entries made 40,000 copies.
  - The `searchParams` of a `ReactiveURL` stop following when the component or service that made the URL is destroyed. Before, one watcher was left for each one.
  - `provideRunes()` stops hydrating, and leaves no unhandled rejection, when the app never becomes stable.
  - A `resource` whose source reads a `computed` signal no longer runs the source again when a change leaves that `computed` as it was. A source that reads a plain signal directly still runs twice for each change.
  - `searchParam('q', { default: null })` type checks, as it does in core.
  - The limits page says that values made at module level never stop following.
- b285745: Fixes for the compiler of Vue and Angular, from the audit of 0.13.0 (TR-1 to TR-9). What builds now, and what did not:
  
  - Code without semicolons builds. A class field that holds a rune, and a `super()` in a class that Vue marks, used to give output that did not parse.
  - `$inspect(a).with(fn)` keeps `fn` where it is, so a function that reads a rune or calls `$state.snapshot` compiles right. `$inspect(a,).with(fn)` and `$inspect().with(fn)` work. `$inspect(a).with` that is not called is an error. Before, they gave broken code.
  - A decorator that reads a rune, such as `@Dec(tag) count = $state(0)`, compiles right. A type such as `typeof b` in `$state(0) as typeof b` points at the value of `b`.
  - In Vue, `$$markRaw(this)` comes after every `super(...)` of the constructor, also one in an `if` or in an expression. It used to come before `super`, which throws.
  - `$derived(a + b)!` and `$state(c ? a : b) as Foo` keep their meaning: the argument is put in parentheses when a type wrapper is moved.
  - In `<script setup>`, a `let d = $derived(...)` is writable, as a `let` that holds `$state` is, so a template can assign to it.
  - A private derived field that the class assigns (`this.#d = 5`) is writable. `this.d = $state.snapshot(x)` no longer hides the write. A write in a nested class or in a function with its own `this` is not counted. A write by destructuring or in a `for` loop head is.
  - Angular: `override`, `private` and `protected` stay on the generated accessors, so `noImplicitOverride` passes and a private field stays private. A field that only the constructor sets keeps its type. `x?: number = $state()` and `x!: number = $state(0)` type-check. A field that holds a rune twice (a field and the constructor) is an error that says so.
  - `items.map($state.snapshot)` works. Any other rune that is not called (`const s = $state`, `$state?.(0)`) is an error, where it used to fail only when it ran. `import def, { $state } from '@re-runes/vue'` keeps `def`. A shebang and `'use client'` stay first in the file. A newline in the file name of `$inspect.trace()` is escaped.
  
  Not changed: a field marked `readonly` still gets a setter (the keyword cannot go on an accessor). Assigning to a `const` that holds `$state` is left to TypeScript.
- 2c1caf3: - The peer range of `@tanstack/react-query` is `^5.8.2`. 5.1.0 does not exist on npm, and CI tests from 5.8.2.
  - `@angular-devkit/architect` is now a dependency of `@re-runes/angular`, so strict installs (pnpm without hoisting, Yarn PnP) find it, and `ng add` saves the package to `dependencies`.
- Updated dependencies [e4db387]
- Updated dependencies [b285745]
- Updated dependencies [9c61aca]
- Updated dependencies [179d3b5]
- Updated dependencies [6e77ea5]
- Updated dependencies [04f4351]
- Updated dependencies [0fdb38a]
  - @re-runes/core@0.14.0
  - @re-runes/transform@0.14.0

## 0.13.0

### Minor Changes

- 9096ee8: `resource` before the freeze. `current` is typed `T`, not `T | undefined`, when `initial` is given: `resource()` then returns `Resource<T, T>`; `Resource` has a second type parameter, the type of `current`, which defaults to `T | undefined`, so `Resource<T>` still compiles. The types use `NoInfer`, so TypeScript 5.4 or later. Breaking: a fetcher that rejects with `undefined` now sets `error` to an `Error` that says so, where it read as a success; `load()` gives `undefined` for it. Breaking: `load()` whose request a later `load()`, `refetch()` or change of source replaced now waits for the newest request and gives its data, where it gave `undefined` or older data. Documented, not changed: one version for `current`, `loading` and `error` (read `current` through a `$derived` to skip changes of `loading`), and `loading` with no reader is what the first reader will see, `true` with `error` after a failure.
- 086458b: Breaking: `resource` with a fetcher alone follows nothing. Before, in React and core, the state that the fetcher read before its first `await` was followed, but not after a start that found a fresh answer (`initial` with a `staleTime`, `hydrate`, or a reader that came back within `staleTime`), and never in Vue and Angular. Now a change of that state never fetches, in every framework, and in development the resource warns once that its fetcher read state. To move, give that state as the source: `resource((ctx) => fetchPage(page.n, ctx.signal))` becomes `resource(() => page.n, (n, { signal }) => fetchPage(n, signal))`. A fetcher alone that calls `getAbortSignal()` now fails with an error: use the `signal` of its context.
- 41fef39: `resource`: keys and the cache. A source value that has no JSON form (a `Map`, a `Set`, a function, a symbol, a `BigInt`) is refused in production and development; before, production gave it a key that other values shared, and a symbol was dropped silently in both. Values that JSON writes the same no longer share a key: `NaN`, `Infinity` and `null` are three keys, and so are `{ a: undefined }` and `{}`. The cache keys of source values that contain `undefined`, `NaN` or `Infinity` change, so a `dehydrate()` payload from an older server does not match a newer client for those values (the client fetches instead). New `clear()` drops every kept answer and the request that is running, and fetches again at once if something reads the resource; call it on sign-out, with the user's id in the source, so that the next user never finds the data of the last. `clear()` and `invalidate()` called while the last reader is going now fetch for a reader that comes in the same task.

### Patch Changes

- 10215e4: Docs for AI coding assistants: a "Rules for AI coding assistants" page for each framework (`ai-rules.md`, `vue-ai-rules.md`, `angular-ai-rules.md`), shipped in the package as `docs/`, so that it can be read at `node_modules/@re-runes/<framework>/docs/`. Each getting-started page and package README has a block to paste into `AGENTS.md` or `CLAUDE.md`. The runes have JSDoc with an example and a link to their page. No change of behavior.
- eb6f069: The `typescript` peer range is `>=5.9 <7`. It was `>=5.9`, with no upper bound, but the build hook depends on the shape of `ts.sys`, and it is tested with TypeScript 5.9 and 6.0 only.
- 6d5abd2: The errors that re-runes throws about a cache key that is not JSON (`resource()`), and about `devtools(state)` without state, now carry the original error as `cause`.
- 5a2f900: The adapters now depend on `@re-runes/core` (and, for Vue and Angular, `@re-runes/transform`) with an exact version, not `^`. The packages are released together and share state through core, so an install can no longer pair an adapter with a core of another version. `changeset version` keeps the pins in step.
- df0e3c6: Vue and Angular: `typeof n` in a type is the type of the value, not of its handle. For a `let n = $state(0)` that is assigned somewhere, `type N = typeof n` is now `typeof n.value` in the output, so `const m: N = 3` type-checks. `typeof n.a` becomes `typeof n.value.a`.
- Updated dependencies [6d5abd2]
- Updated dependencies [9096ee8]
- Updated dependencies [086458b]
- Updated dependencies [41fef39]
- Updated dependencies [df0e3c6]
  - @re-runes/core@0.13.0
  - @re-runes/transform@0.13.0

## 0.12.0

### Minor Changes

- 0bbd6f2: New: `resource()`, server data as state: a fetch that follows state, with a cache (`staleTime`, `max`, `keepPrevious`, `invalidate`, `refetchOnFocus`), `load()`, `dehydrate()` and a `hydrate` option so a page rendered on the server hydrates without a second request. Vue and Angular: a source that reads a ref or a signal is followed. ESLint: `resource` is a state factory. See docs/resource.md.

### Patch Changes

- Updated dependencies [0bbd6f2]
  - @re-runes/core@0.12.0
  - @re-runes/transform@0.12.0

## 0.11.4

_This version was never published to npm. Its changes are in 0.12.0._

### Patch Changes

- @re-runes/core@0.11.4
  - @re-runes/transform@0.11.4

## 0.11.3

### Patch Changes

- @re-runes/core@0.11.3
  - @re-runes/transform@0.11.3

## 0.11.2

### Patch Changes

- Vue and Angular: the compiler no longer loses or miscompiles these.
  
  - A decorator on a rune field (`@Input() value = $state(0)`) was dropped. It now goes on the getter that the field becomes.
  - `$state` or `$derived` in a constructor that is not a plain `this.name = …` (`this['x'] = $state(0)`, `this.x ??= $state(0)`) was left as it was, with its import removed. It is now a compile error.
  - A private rune field read through an optional chain (`other?.#x`) gave the handle, not the value.
  - A class inside a class, with a private field of the same name as a rune field of the outer one, had its own field rewritten.
  - A rune imported under another name (`import { $state as s }`) was an "unknown rune". It now compiles.
  - `$inspect.trace()` without a label in a file whose name has a quote made code that did not parse.
  - Vue: a component with both `<script>` and `<script setup>` has only `<script setup>` compiled. Runes in the plain `<script>` are now a compile error, not a failure when they run.
- Updated dependencies
  - @re-runes/transform@0.11.2
  - @re-runes/core@0.11.2

## 0.11.1

### Patch Changes

- @re-runes/core@0.11.1
  - @re-runes/transform@0.11.1

## 0.11.0

### Minor Changes

- c21a3f3: Vue and Angular: `entryState` (in `/reactivity`) and Redux DevTools (`@re-runes/vue/devtools`, `@re-runes/angular/devtools`) work. DevTools shows an object or an array made by `$state`, not a class instance. Core: `@re-runes/core/devtools` also exports `connectDevtools` and `applyState`, which the Vue version is built on; `devtools` behaves as before.

### Patch Changes

- Updated dependencies [c21a3f3]
- Updated dependencies [66f5bf1]
  - @re-runes/core@0.11.0
  - @re-runes/transform@0.11.0

## 0.10.0

### Minor Changes

- a389123: Parallel TypeScript compilation stays on. Angular compiles in a worker thread with a copy of `typescript` of its own, so a worker is now started with a preload that makes the same patch there; the builders no longer set `NG_BUILD_PARALLEL_TS=0`. A development build of Super Productivity takes 19.7 s, against 27 s without parallel compilation. A file with a mistake is reported, in a build that compiles in a worker, as a TypeScript error with the message and the code frame in it.
  
  Builders for the webpack builders of `@angular-devkit/build-angular`, which Angular has deprecated: `@re-runes/angular:browser`, `:webpack-dev-server` and `:webpack-karma`. `ng add` maps `@angular-devkit/build-angular:browser`, `:dev-server` (to the webpack one when the project has a `browser` target) and `:karma`.

### Patch Changes

- @re-runes/core@0.10.0
  - @re-runes/transform@0.10.0

## 0.9.0

### Minor Changes

- 6d42340: `$effect.tracking()` in Angular: `true` while a `computed`, an effect or a template reads it, `false` in a constructor, an event handler and inside `untrack`. It was a compile error. The compiler of `@re-runes/transform` takes a `tracking` option in its `Target` for a framework whose runtime exports `tracking()`; without it the error stays.
- a52a65d: Builders for tests: `@re-runes/angular:karma` and `@re-runes/angular:unit-test`, which run Angular's own `@angular/build:karma` and `:unit-test` through the same compiler as `application` and `dev-server`. Before, a spec that created a component with `$state` threw "$state ran without being compiled". `ng add` now sets them too. The docs say what to write for a `Signal`-taking API (`computed(() => this.count)`) and for host bindings (`open`, not `open()`).

### Patch Changes

- Updated dependencies [6d42340]
- Updated dependencies [0ecf8b6]
- Updated dependencies [0ecf8b6]
- Updated dependencies [3085db9]
  - @re-runes/transform@0.9.0
  - @re-runes/core@0.9.0

## 0.7.0

### Minor Changes

- First release: Svelte 5 runes for Angular 22. `$state`, `$state.raw`, `$state.snapshot`, `$derived`, `$derived.by`, `$effect`, `$effect.pre`, `$effect.root` and `$inspect` in components, services, classes and `*.rune.ts` files, on Angular's own signals, so templates, `computed` and `input()` follow them. Builders (`@re-runes/angular:application` and `:dev-server`, set by `ng add @re-runes/angular`) compile them. `@re-runes/angular/reactivity` has `ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL`, `ReactiveURLSearchParams`, `persisted`, `searchParam`, `MediaQuery` and `createSubscriber`; `/reactivity/window` the window values. `provideRunes()` is for hydration and `@re-runes/angular/server` has `provideRunesServer()`, the request guard.
- Not in this release: other builders (`ng test`, webpack), `$effect.tracking`, `$inspect.trace`, `entryState` and `devtools`. See the README.
