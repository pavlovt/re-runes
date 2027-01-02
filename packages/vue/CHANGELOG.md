# @re-runes/vue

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
- 3a18867: An edit of a rune file that holds state reloads the page in the Vite dev server. It used to empty the state and leave the page as it was. A rune file with only functions and classes is updated as before.
- e5fe8a8: On a server, a child that writes an item of module state is refused also when the item came from `renderList`, or from the `v-for` of a component that a package ships compiled, if that package is in the server bundle.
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

- a22ffd2: On the server, a child that writes an item a `v-for` gave it is refused again with Vue 3.5.49 and later.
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

- 1e2373d: `ReactiveValue` is exported from the `reactivity` entry of every package: a value read from outside, with `current`, a listener that runs only while something follows it, and a fallback for the server. It is what `MediaQuery` and the window values are built on. `ReactiveMap` has `getOrInsert` and `getOrInsertComputed` on every engine and in its types, also where the engine's `Map` has none yet.

### Patch Changes

- Updated dependencies [97031a7]
- Updated dependencies [1e2373d]
  - @re-runes/core@0.18.0
  - @re-runes/transform@0.18.0

## 0.17.2

### Patch Changes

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
- 34b4639: The oldest versions that are declared to work are now ones that do:
  
  - `@re-runes/vue` needs Vue 3.5.12 or later. Up to 3.5.11, Vue runs a watcher once during a server render, so an `$effect` ran on the server.
  - `withReRunes` needs Next.js 15.0.4 or later (or 16). Earlier 15.0 releases ask for a release candidate of React 19, and cannot be installed beside the React that `@re-runes/react` needs.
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

- 0fdb38a: A class field `$state` or `$state.raw` that reads a constructor parameter property is now a compile error, with a code frame. `count = $state(this.svc.start)` with `constructor(private svc: Svc) {}` is refused because whether it works depends on unrelated plain fields and on `useDefineForClassFields`. With `false` and no other field that has a value, it throws a TypeError when the class is made. With `true`, the Angular build fails with TS2729. With `false` and another field that has a value (`title = 'x'`), it happened to work, and now it is refused too. To fix it, use `inject()` (Angular), or set the field in the constructor body: `this.count = $state(this.svc.start)`. A `$derived` and a function that read it are not affected, as they run later.
- 2d1e4e9: The request guard on the server refuses more in Vue, from the audit of 0.13.0 (SEC-1, SEC-3).
  
  - State that a module body makes is now module state, also when the body first runs while a request renders (a lazy import, a `require` in `setup`). Before, a later write in a render was allowed, and could show one user's data to another. The plugin marks the body of each file that imports a rune or `@re-runes/vue/reactivity` when it builds for the server (`moduleStart`, `moduleEnd`, `moduleWait` and `moduleResume` come from `@re-runes/vue/guarded`). A top-level `await` is supported. A `.vue` file is not marked.
  - `ReactiveMap` and `ReactiveSet` are guarded on the server: a write to one that was made before the request is refused while a request renders. Before, it was allowed.
  - What a read gives is guarded too: `map.get(id)`, `.values()`, `.entries()`, `for...of`, `forEach`, `find`, `filter`, `map` and the like give items that refuse a write, so `store.users.get(id).name = 'x'` in a render is refused. A getter that writes, `Object.setPrototypeOf` and `Object.preventExtensions` are refused. Breaking for code that wrote to module state this way during a render and was not refused.
  - `ReactiveMap` has `getOrInsert` and `getOrInsertComputed`, the same on the server and in the browser; a write by them is refused in a render only when the key is missing. `ref(existingRef)` and `shallowRef(existingRef)` give that ref, as Vue does. A function used as a value or a key (`handlers.includes(fn)`, `registry.get(Class)`) is found on the server as it is in the browser, and a subclass of `ReactiveMap` or `ReactiveSet` keeps its own methods and `#private` fields. A browser build does not carry the guard.
  - Not reached, and written in the Vue limits: `toRaw` and `markRaw`, a `shallowRef` inside state, a `reactive` imported from `vue`, a render function that hands out an array's items with `renderList`, state made at the top level of a plain `<script>` block (a `.vue` file is not marked), and state made after an `await` inside an async helper.

### Patch Changes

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
- 6610ded: Packaging: the shared files in `dist` (`chunk-*`) now count as having side effects. They set up the render checks when they load, and a bundler that takes the package as free of side effects dropped them for some imports, for example only `proxy`, `batch` or `untrack`, or a module `$state` read by a plain function. The app then built without the checks that warn about writes during render. Nothing changes in how you write code. For Vue, `index.js` is also listed, because webpack and Rollup skip a file that only re-exports, and the import of the chunk went with it.
- c423cc1: Fixes for leaks and repeated work in the Vue runtime, from the audit of 0.13.0 (VUE-1 to VUE-6):
  
  - A `$derived` that is assigned no longer runs its function with no reader, and no longer leaves a watcher on its inputs when it is made outside a component. It is lazy, as a `$derived` is. An assigned value now stands only until the computation runs again, even if it gives the same value.
  - A value that Vue follows through the bridge (`persisted`, `searchParam`, `MediaQuery`, the window values) no longer makes a deep copy for each read. The copy is made once for each change.
  - The `searchParams` of a `ReactiveURL` stop following when the component that made the URL goes. Before, one watcher was left for each mount.
  - `$effect.root`: the stop function can be called twice, and the effects stop if the function or the cleanup throws.
  - `$state.snapshot` copies what `toJSON` returns, keeps a `RegExp`, a typed array and an `ArrayBuffer`, copes with a ref that holds itself, and keeps an own `__proto__` key as data.
  - `devtools()` does nothing in production, also for state that is not reactive.
  - The limits page says that values made at module level never stop following.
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
- 5a2f900: The adapters now depend on `@re-runes/core` (and, for Vue and Angular, `@re-runes/transform`) with an exact version, not `^`. The packages are released together and share state through core, so an install can no longer pair an adapter with a core of another version. `changeset version` keeps the pins in step.
- df0e3c6: Vue and Angular: `typeof n` in a type is the type of the value, not of its handle. For a `let n = $state(0)` that is assigned somewhere, `type N = typeof n` is now `typeof n.value` in the output, so `const m: N = 3` type-checks. `typeof n.a` becomes `typeof n.value.a`.
- 66259b1: Vue: in development, an `$effect` or `$effect.pre` that is made where no component or scope owns it (at module level outside `$effect.root`, in an event handler, or after an `await`) warns that it never stops. Svelte throws `effect_orphan` for the same case.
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

- Vue: `$state(true)` and `$state(false)` are a `boolean` for `vue-tsc`. Before, `let on = $state(false)` was the constant `false` in a template, and `@click="on = true"` was a type error in the editor; the fix was `$state<boolean>(false)`.
- @re-runes/core@0.11.4
  - @re-runes/transform@0.11.4

## 0.11.3

### Patch Changes

- Vue: a component that hydrates after `mount()` returns (an async `setup` under `<Suspense>`) now gets what the server gave while it hydrates, and the real value of a `MediaQuery`, a window value or `persisted` after it has rendered. Before, it read the real value at once and Vue warned about a hydration mismatch.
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

- Vue: `$inspect.trace()` names a change of an array once, as `array` with its new contents, and no longer lists its index and its length as two changes.
- @re-runes/core@0.11.1
  - @re-runes/transform@0.11.1

## 0.11.0

### Minor Changes

- c21a3f3: Vue and Angular: `entryState` (in `/reactivity`) and Redux DevTools (`@re-runes/vue/devtools`, `@re-runes/angular/devtools`) work. DevTools shows an object or an array made by `$state`, not a class instance. Core: `@re-runes/core/devtools` also exports `connectDevtools` and `applyState`, which the Vue version is built on; `devtools` behaves as before.
- 66f5bf1: Vue: `$inspect.trace()` works as the first statement of an `$effect` or `$effect.pre`. It logs why the effect ran again, from what Vue reports to a watcher (development builds). In `$derived.by` it is still a compile error, and in Angular too. The compiler takes a `trace` option in a target.

### Patch Changes

- Updated dependencies [c21a3f3]
- Updated dependencies [66f5bf1]
  - @re-runes/core@0.11.0
  - @re-runes/transform@0.11.0

## 0.10.0

### Minor Changes

- 256df81: The request guard on the server. The Vite plugin compiles state with a check on every write when Vite builds for the server (`ssr`), and a write to state that a module made, while a component renders, throws, as in `@re-runes/react` and `@re-runes/angular`. Checked with `renderToString` and with Nuxt 4 (`nuxt build` and `nuxt dev`). A build for the browser is not changed. New entry `@re-runes/vue/guarded`; the plugin's `transform` takes `{ ssr }`.
  
  `$effect.tracking()` works in Vue: `true` while an effect, a `$derived`, a `watch` source or a render reads it, `false` elsewhere and inside `untrack`.

### Patch Changes

- @re-runes/core@0.10.0
  - @re-runes/transform@0.10.0

## 0.9.0

### Patch Changes

- 3085db9: `$state.snapshot(x)` follows the state: a template or a `computed` that shows a snapshot re-runs when `x` changes, as in Svelte and in `@re-runes/react`. Before, it read through `toRaw` and went stale.
- Updated dependencies [6d42340]
- Updated dependencies [0ecf8b6]
- Updated dependencies [0ecf8b6]
- Updated dependencies [3085db9]
  - @re-runes/transform@0.9.0
  - @re-runes/core@0.9.0

## 0.7.0

### Minor Changes

- First release: Svelte 5 runes for Vue 3.5 and later. `$state`, `$state.raw`, `$state.snapshot`, `$derived`, `$derived.by`, `$effect`, `$effect.pre`, `$effect.root` and `$inspect` in `<script setup>`, in `.ts` files and in classes, run by Vue's own reactivity, so `v-model`, props, `watch` and the devtools see them like any other ref. A Vite plugin (`@re-runes/vue/vite`) compiles them. `@re-runes/vue/reactivity` has `ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL`, `ReactiveURLSearchParams`, `persisted`, `searchParam`, `MediaQuery` and `createSubscriber`, and `@re-runes/vue/reactivity/window` has the window values. `createContextStore` and the `hydration` plugin are the Vue parts of what `@re-runes/react` has.
- Not in this release: the request guard (Vue's `reactive` has no hook for a write, so state shared by requests on a server is not checked), `$effect.tracking`, `$inspect.trace`, `entryState` and `devtools`. See the README.
- The compiler is now `@re-runes/transform`, a package of its own that `@re-runes/vue` and `@re-runes/angular` share. A value from the browser (`MediaQuery`, the window values) no longer starts listening while a server renders, which looked for a `window` that is not there.
