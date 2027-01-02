# @re-runes/react

## 0.22.0

### Minor Changes

- a7b4d17: A component that reads `record[id]`, `map.get(id)`, `map.has(id)` or `set.has(id)` by a key that it knows from the start (a prop, a field of one, a constant, or a variable of its body) renders for a change of that key alone, and no longer for any change of the object or the map.
- 209fcc5: `ensure()` of a resource gives a fresh answer as it is, or waits for the request that runs, and sends one only if there is neither. `load()` always sends one, as before.
  
  `refetch()` gives the answer, and waits for the newest request if a later one replaced its own. `load()` and `refetch()` no longer wait for a request that was replaced and whose fetcher does not listen to its `signal`.
- 6613f50: `reRunes({ include, exclude })`, and `withReRunes(config, { include, exclude })` for Next.js: which files are compiled. Each takes a path, a regular expression, or a list of them.
  
  An import that only the event handlers of a component use is no longer read while it renders. This also goes for a handler that is a function of its own (`const save = () => …`, `onClick={save}`). A prop whose name starts with `onRender` does not count as an event handler.
- 4722907: A `keyed` family has `keys()`, and `delete(key)` to forget one resource.
- bc3d442: `node --import @re-runes/react/node` runs rune files, and the components that read their state, with no bundler: under `node --test`, in a script or on a server. It needs Node.js 22.15 or later.
- d96ab7d: `persisted`: `tabs: false` keeps the page's own value whatever another tab writes, `storage` also takes an object with `getItem`, `setItem` and `removeItem` (a cookie, for example), and `flush()` writes a waiting change now.
- 2a4274f: `resource`: `previous` says that `current` is still the data of another source value (with `keepPrevious`), so a list can be dimmed while another filter loads. `patch(fn)` is an `update()` that also writes before the first answer and leaves a running request alone. `refetchInterval` asks again every so many milliseconds while something reads the resource, not in a hidden tab. `resourceGroup(name, { onError })` hears each failed request of its members, for one place for messages. `pages` has `moreError`, what the last `more()` threw.
- 3981bb6: `testAsBrowser()` of `@re-runes/core/testing` lets a test in plain Node, with no `document`, run as in a browser: a `resource` shows each answer and each write, readers start it, and `persisted` keeps its value. It throws when `NODE_ENV` is `production`.
- 60d1e8b: `useFactory(create, [values])` makes a new instance in the render in which one of the values changes, so that a resource in it follows a prop or the value of a hook. `useKeepPrevious(family.of(key))` shows the answer of the key before while a new key of `keyed` has none.

### Patch Changes

- 3386dea: `keyed`: a resource that the family let go of while a component still had it is the one of its key again when it is asked for. Before, a second one was made, which sent the request once more.
- 983a82f: An object with large plain data in it, which a function gives to a component, is no longer gone through on each render: the lists in it are looked through for state once, and an object that `$state.raw` holds is too.
- 3a18867: An edit of a rune file that holds state reloads the page in the Vite dev server. It used to empty the state and leave the page as it was. A rune file with only functions and classes is updated as before.
- d3bc258: State that is read by a computed key: a component no longer throws when a function declaration that reads the state is called above the line that makes the key, or when a key beside another is a `bigint`. `map['get'](key)` beside `map.get(key)` is followed too, and keys that only thrown-away renders asked for are dropped again.
- ea038d1: The Vite, Rollup and esbuild plugins resolve and read each file once for a whole build when they look for shared state behind imports, and no longer once for each file that leads there. An app with many barrels starts and runs its tests faster.
- 3c8f95c: A library hook that throws a promise it keeps for its client no longer stays on the Suspense fallback. A component that suspends as it mounts, or after state that the client reads has changed, gets the same client again when React retries it.
- ee566ea: In development the warning about shared state that a component reads and does not follow also comes where no component with runes is on the page, such as one that `exclude` leaves out.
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
- Updated dependencies [3371b8c]
- Updated dependencies [0c8eaa3]
- Updated dependencies [1e6eb83]
- Updated dependencies [81dff2b]
- Updated dependencies [b180e1e]
- Updated dependencies [57959f5]
- Updated dependencies [766bc0d]
  - @re-runes/core@0.21.0

## 0.20.1

### Patch Changes

- Updated dependencies [2ec19a4]
  - @re-runes/core@0.20.1

## 0.20.0

### Minor Changes

- 65080ed: `pages` is a resource for a list that grows page by page. `pages(source, fetcher, { next })` gives the pages so far as `current`, and `more()`, `hasMore` and `loadingMore`. `next` is given the last page, the source value and the pages so far, for an API that takes an offset. Each source value keeps its own list, `update()` reaches every page, and a refetch asks for the pages that are shown in order. With `all: true` every request reads to the end. `bindPages(client)` is the same for an HTTP client, where `next` gives the call of the next page.
  
  `keyed` makes a resource for each key: `const userOf = keyed((id: string) => resource(() => id, fetchUser))`, and `userOf.of(props.id).current` in a component. `of` is no hook and may be called while a component renders. Two components with one key share one request, and a new key never shows the data of the one before. `get(key)` and `values()` are for writes. The function may give a `resource`, a bound one, or `pages`.
  
  An app that uses `resource` alone ships neither.

### Patch Changes

- Updated dependencies [65080ed]
  - @re-runes/core@0.20.0

## 0.19.0

### Minor Changes

- 39cec12: A rune file for several frameworks can use another package's entry for re-runes. `import { bind } from 'torioki/re-runes'` is read as `torioki/re-runes/react`, `torioki/re-runes/vue` or `torioki/re-runes/angular`, whichever framework the app has, as `@re-runes/core/runes` is read as the app's own package. It holds for every `<package>/re-runes`; a relative path is left alone. With torioki it needs 0.31 or later.

### Patch Changes

- 7cdbe59: A value that is read through `createSubscriber` is followed when it sits in a `$state.raw` field of a class. In React `start` never ran for it, so a query or an action of torioki in a class field kept its first value on the page. It holds for a read of the field, of a `$derived` field, of a getter and of a method, for an instance of a component and of a module, and for any plain object with getters in such a field, such as what a factory made. An `$effect` in the class that only reads the value is no longer needed.
- Updated dependencies [39cec12]
- Updated dependencies [7cdbe59]
  - @re-runes/core@0.19.0

## 0.18.0

### Minor Changes

- 1e2373d: `ReactiveValue` is exported from the `reactivity` entry of every package: a value read from outside, with `current`, a listener that runs only while something follows it, and a fallback for the server. It is what `MediaQuery` and the window values are built on. `ReactiveMap` has `getOrInsert` and `getOrInsertComputed` on every engine and in its types, also where the engine's `Map` has none yet.

### Patch Changes

- Updated dependencies [97031a7]
- Updated dependencies [1e2373d]
  - @re-runes/core@0.18.0

## 0.17.2

### Patch Changes

- Updated dependencies [d60d615]
  - @re-runes/core@0.17.2

## 0.17.1

### Patch Changes

- Updated dependencies [04390f9]
  - @re-runes/core@0.17.1

## 0.17.0

### Minor Changes

- 2de8998: A resource bound to an HTTP client. `bindResource(client)` gives a `resource` whose source gives the call and that has no fetcher: `export const resource = bindResource(fetchClient({ baseURL: '/api' }))`, and then `resource<Todo[]>(() => ({ url: '/todos', query: { done: filter.done } }))`. `fetchClient(options)` is the client for plain `fetch`, with an `HttpError` for an answer that is not ok. A client is an object with `send(call, { signal })`, so axios, ky and others fit in a few lines, and [torioki](https://pavlovt.github.io/projects/torioki/docs/re-runes/) builds its `bind(api)` on it.
  
  `follow`, a new option of `resource`: a function that runs while something reads the resource, to hear what makes its answers old (the cache of a client, a WebSocket, a `BroadcastChannel`) and call `invalidate()`, `set()` or `update()`.
  
  React: the plugin compiles a component that reads a bound resource wherever the resource was made. A plain file that calls `bindResource`, or that imports another package's entry for re-runes (as `torioki/re-runes/react`), is followed like a barrel to a rune file.

### Patch Changes

- Updated dependencies [2de8998]
  - @re-runes/core@0.17.0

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
- 34b4639: The oldest versions that are declared to work are now ones that do:
  
  - `@re-runes/vue` needs Vue 3.5.12 or later. Up to 3.5.11, Vue runs a watcher once during a server render, so an `$effect` ran on the server.
  - `withReRunes` needs Next.js 15.0.4 or later (or 16). Earlier 15.0 releases ask for a release candidate of React 19, and cannot be installed beside the React that `@re-runes/react` needs.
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
- ad07a1f: An `$effect` in a component that uses a class instance it read while rendering (`const { search } = shop`, a prop, `useFactory`, a context store) no longer runs again after every change of that instance. It runs again when what it read of the instance changes, or when it is another instance, as it already did for an instance from a `*.rune` file or in `$state`. The same holds for an object with getters or a `$state` object that a factory made. Before, an effect that opened a subscription which writes into the instance opened it again without end.
  
  An effect that uses the instance through a `$derived` in the component (`$derived(todo.label())`) still runs again whenever that `$derived` is made again, which is after each change of the instance.
- 14ecd7e: `resource`: the request of `invalidate()` is sent in a microtask after the call, as that of `clear()` is. Several calls make one request, a `set()` that follows makes none, and nothing is sent if the last reader has gone by then. `loading` changes at once, as before. A test that counts requests right after `invalidate()` has to wait for that microtask.
- e619a20: A `$derived` that is assigned, such as a draft that a visitor types over (`let draft = $derived(search.label())`), loses the assigned value only when something that it read changes, as in Svelte.
  
  - **React.** Any change of a class instance, or of an object of a `$state` list used as a whole (`$derived(describe(todo))`), reset it, also of a field that it did not read. And another instance or item that gives the same value did not reset it; now it does.
  - **Angular.** Any change inside a `$state` object, a `ReactiveMap` or a `ReactiveSet` that it read reset it, also of another field or key.
  
  The compiled form of an assigned `$derived` changed: code that was compiled by an earlier version, such as a library that ships compiled output, has to be compiled again.
  
  A plain object that is not state is still told by the value that was read of it. In React, an object of a `$state` list that is used only through a function or another `$derived` of the component still counts as a whole. Both are in the docs, under "Overriding a derived value".
- 93b6312: Next.js 15.0 to 15.2 with Turbopack: the app starts again when it has a rule of its own, with `loaders`, for a file type that `withReRunes` also handles. These versions refuse the list of two rules that was made, so both sets of loaders are now one rule, and re-runes sees the source as written.
- 65ec38b: React: a `resource`, or another instance that runs while it is followed, in a `#private` rune field (`#list = $state.raw(resource(…))`) now starts when a component reads it through a getter, a method or a `$derived` field of the class. Before, it never started and `loading` stayed `true`. One that no component has read is still not started.
  
  In development, a component that reads a `resource`, `MediaQuery` or the like that it does not follow, such as one in a plain private field (`#list = resource(…)`), is now warned about. The warning no longer appears for an instance in an object that a factory made, which is followed.
- Updated dependencies [d861e55]
- Updated dependencies [bdbebec]
- Updated dependencies [14ecd7e]
- Updated dependencies [e619a20]
- Updated dependencies [65ec38b]
- Updated dependencies [c4c1396]
- Updated dependencies [14ecd7e]
- Updated dependencies [14ecd7e]
- Updated dependencies [14ecd7e]
- Updated dependencies [3d8e47b]
- Updated dependencies [b134562]
  - @re-runes/core@0.15.0

## 0.14.0

### Minor Changes

- 049e6d3: A shared value made in a plain file is now a compile error. In a file that is not a `.rune` file, `persisted(...)`, `resource(...)`, `searchParam(...)` and `entryState(...)` at the top level used to compile, and a component that read the value never updated. They now fail with the same message `new ReactiveMap()` already had, which says to rename the file to `.rune.ts`. For a `.test.`, `.spec.` or `.stories.` file the message says to move the value into a `.rune.ts` file and import it, because a renamed file would no longer be run.
  
  What is still fine: `persisted`, `resource`, `searchParam` and `entryState` inside any function, in any file. A `new ReactiveMap()` (or another reactive class) is fine only inside a component or a hook, as before.
  
  One more break: the namespace form `new R.ReactiveMap()` used to be accepted anywhere. Now it is an error in a plain helper function and in a class field too, like the named form.
  
  Three more fixes in the compiler. In a `.rune` file, a component that reads a top-level `new ReactiveMap()` or `new Store()` through a function of the same file is now rewritten, so it updates. A component that calls one of two functions that call each other, and read state, is rewritten whichever function comes first. A `.rune` file that imports only `@re-runes/react/query` or `@re-runes/react/devtools` is now marked as module code like any other.
- 179d3b5: The request guard on the server refuses more, from the audit of 0.13.0 (SEC-1, SEC-2).
  
  - State that a module body makes is now module state, whenever the body first runs. Before, a `.rune` module (React) or a lazy route (Angular) that was first evaluated while a request rendered made state that was not guarded: a later write in a render was allowed, and could show one user's data to another. `moduleStart` and `moduleEnd` mark the body, and `created()` counts what is made between them as shared. Breaking for code that wrote to such state during a render and was not refused.
  - Angular: the compiled output of every file that has a rune, or that imports `@re-runes/angular/reactivity`, now calls `moduleStart()` and `moduleEnd()` (from `@re-runes/angular/internal`). They have no effect in a browser build. A top-level `await` and a `for await` in such a file are supported: `moduleResume(await moduleWait(x))` (which also resumes the body when `x` rejects and the body catches it), so that the time spent waiting is not module code. The same for `.rune` files of React. Not covered: state made after an `await` inside an async function that the body calls (the waiting time is not module time): make it in the body. An `await` in a computed method key and `await using` in a top-level file are compile errors.
  - Angular: the mark of a request ends with the request. `provideRunesServer()` clears it when the injector of the request is destroyed, so a write to module state in a route handler or a later task, once the platform is destroyed, is allowed again.
  - `moduleStart` and `moduleEnd` take and return a value, and are safe to call from code that was compiled before, with no argument. `moduleWait` and `moduleResume` are new. A body that throws never reaches its end: the depth is set back to 0 by a microtask, so the code that runs after it in the same job counts as module code until then.
  - Module init code may write to start-up state: inside a module body the render check does not hold for writes (module init runs once per process). This is where the guard refuses less: a write is also allowed in the window after a body that throws, until the microtask that resets the depth.
  - `@re-runes/transform`: `Target.moduleMarkers` (default false) emits the markers for a whole file (never for a `script` of another file or a `component`).

### Patch Changes

- 2c1caf3: - The peer range of `@tanstack/react-query` is `^5.8.2`. 5.1.0 does not exist on npm, and CI tests from 5.8.2.
  - `@angular-devkit/architect` is now a dependency of `@re-runes/angular`, so strict installs (pnpm without hoisting, Yarn PnP) find it, and `ng add` saves the package to `dependencies`.
- 6610ded: Packaging: the shared files in `dist` (`chunk-*`) now count as having side effects. They set up the render checks when they load, and a bundler that takes the package as free of side effects dropped them for some imports, for example only `proxy`, `batch` or `untrack`, or a module `$state` read by a plain function. The app then built without the checks that warn about writes during render. Nothing changes in how you write code. For Vue, `index.js` is also listed, because webpack and Rollup skip a file that only re-exports, and the import of the chunk went with it.
- 91a923b: Bundler fixes from the audit of 0.13.0:
  
  - A build no longer fails when a plugin makes a virtual module with a `.ts` or `.js` name and no `\0` in front (for example `virtual:cfg.ts`), or when the Next loader follows a file that is not there. Such a module counts as one with no rune imports. Other read errors, such as too many open files or no right to read, still fail the build.
  - The Next setup also runs the loader on `.cjs` and `.cts` files under Turbopack, as it already did under webpack. A config that already has a plain list of loaders for those two is left as it is. The setup no longer throws if the webpack config has no `module`.
- 56e28a3: - A `$derived` in a Server Component is no longer stale. It is computed once and again when what it read is written, as in the browser, and this now includes a deep write to a `$state` array or object, a write to state from `useFactory`, and a value assigned to the `$derived` itself. `$effect.tracking()` stays `false` there.
  - A mutation that settles between the render and the effect that subscribes to it, or while an `<Activity>` is hidden, now shows its result. Queries read their result when they subscribe too, and a component renders again only if the result is different.
  - A `[state, actions]` tuple from `useFactory`, `useFactory(() => [proxy({ n: 0 }), { inc }])`, re-renders when the state changes, and the state in it can be written in a handler. An array that holds state is followed like an object that holds it, and the warning about an unfollowed instance no longer appears for it.
  - State that refers back to itself, such as a parent link (`A = { b: B, c: state }` and `B = { a: A }`), is followed by every component that uses it, not only the first one to render.
  - In development, a server render that reads the client from `setQueryClient()` warns that every request shares it, once for each client that is set. Pass `client` in the options of the query, from a client made for each request. Nothing throws.
- 04f4351: Devtools: a time-travel message with `__proto__` or inherited keys no longer writes them into the state. ESLint: an import from a module named `toString` no longer crashes the rule. Compiler: a spread argument to a rune, such as `$state(...a)`, is a clear error with a code frame and not a Babel TypeError.
- Updated dependencies [e4db387]
- Updated dependencies [9c61aca]
- Updated dependencies [179d3b5]
- Updated dependencies [6e77ea5]
- Updated dependencies [04f4351]
  - @re-runes/core@0.14.0

## 0.13.0

### Minor Changes

- 9096ee8: `resource` before the freeze. `current` is typed `T`, not `T | undefined`, when `initial` is given: `resource()` then returns `Resource<T, T>`; `Resource` has a second type parameter, the type of `current`, which defaults to `T | undefined`, so `Resource<T>` still compiles. The types use `NoInfer`, so TypeScript 5.4 or later. Breaking: a fetcher that rejects with `undefined` now sets `error` to an `Error` that says so, where it read as a success; `load()` gives `undefined` for it. Breaking: `load()` whose request a later `load()`, `refetch()` or change of source replaced now waits for the newest request and gives its data, where it gave `undefined` or older data. Documented, not changed: one version for `current`, `loading` and `error` (read `current` through a `$derived` to skip changes of `loading`), and `loading` with no reader is what the first reader will see, `true` with `error` after a failure.
- 086458b: Breaking: `resource` with a fetcher alone follows nothing. Before, in React and core, the state that the fetcher read before its first `await` was followed, but not after a start that found a fresh answer (`initial` with a `staleTime`, `hydrate`, or a reader that came back within `staleTime`), and never in Vue and Angular. Now a change of that state never fetches, in every framework, and in development the resource warns once that its fetcher read state. To move, give that state as the source: `resource((ctx) => fetchPage(page.n, ctx.signal))` becomes `resource(() => page.n, (n, { signal }) => fetchPage(n, signal))`. A fetcher alone that calls `getAbortSignal()` now fails with an error: use the `signal` of its context.
- 41fef39: `resource`: keys and the cache. A source value that has no JSON form (a `Map`, a `Set`, a function, a symbol, a `BigInt`) is refused in production and development; before, production gave it a key that other values shared, and a symbol was dropped silently in both. Values that JSON writes the same no longer share a key: `NaN`, `Infinity` and `null` are three keys, and so are `{ a: undefined }` and `{}`. The cache keys of source values that contain `undefined`, `NaN` or `Infinity` change, so a `dehydrate()` payload from an older server does not match a newer client for those values (the client fetches instead). New `clear()` drops every kept answer and the request that is running, and fetches again at once if something reads the resource; call it on sign-out, with the user's id in the source, so that the next user never finds the data of the last. `clear()` and `invalidate()` called while the last reader is going now fetch for a reader that comes in the same task.

### Patch Changes

- 10215e4: Docs for AI coding assistants: a "Rules for AI coding assistants" page for each framework (`ai-rules.md`, `vue-ai-rules.md`, `angular-ai-rules.md`), shipped in the package as `docs/`, so that it can be read at `node_modules/@re-runes/<framework>/docs/`. Each getting-started page and package README has a block to paste into `AGENTS.md` or `CLAUDE.md`. The runes have JSDoc with an example and a link to their page. No change of behavior.
- 5a2f900: The adapters now depend on `@re-runes/core` (and, for Vue and Angular, `@re-runes/transform`) with an exact version, not `^`. The packages are released together and share state through core, so an install can no longer pair an adapter with a core of another version. `changeset version` keeps the pins in step.
- Updated dependencies [6d5abd2]
- Updated dependencies [9096ee8]
- Updated dependencies [086458b]
- Updated dependencies [41fef39]
  - @re-runes/core@0.13.0

## 0.12.0

### Minor Changes

- 0bbd6f2: New: `resource()`, server data as state: a fetch that follows state, with a cache (`staleTime`, `max`, `keepPrevious`, `invalidate`, `refetchOnFocus`), `load()`, `dehydrate()` and a `hydrate` option so a page rendered on the server hydrates without a second request. Vue and Angular: a source that reads a ref or a signal is followed. ESLint: `resource` is a state factory. See docs/resource.md.

### Patch Changes

- Updated dependencies [0bbd6f2]
  - @re-runes/core@0.12.0

## 0.11.4

_This version was never published to npm. Its changes are in 0.12.0._

### Patch Changes

- @re-runes/core@0.11.4

## 0.11.3

### Patch Changes

- @re-runes/core@0.11.3

## 0.11.2

### Patch Changes

- @re-runes/core@0.11.2

## 0.11.1

### Patch Changes

- @re-runes/core@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [c21a3f3]
  - @re-runes/core@0.11.0

## 0.10.0

### Patch Changes

- @re-runes/core@0.10.0

## 0.9.0

### Patch Changes

- 0ecf8b6: Fixes from an audit of the React package and the compiler (0.7.1 to 0.7.10):
  
  - Rendering: `useSyncExternalStore` gets a snapshot function that is new on each render, so a transition that yields and then reads a new signal cannot commit a torn tree. The render mode survives a sibling that suspends or throws, cleanups that run before the parent's insertion effect, time slicing and server rendering, and no longer leaves hydration switched on after a server render. The staged `useInputs` and pending reads of a render that React throws away are dropped, so it cannot restart a `$derived` or an `$effect`.
  - `$derived` aborts its `AbortSignal` on a real unmount (and not on StrictMode's first one), and a `use(promise)` inside it is not cached as an error. A `useFactory` or `useStore` that throws no longer leaves the render mode on. The server version of `$derived` follows local state that is written during the same render.
  - `$effect` inputs compare `RegExp` by source and flags, and data that holds itself without a depth limit. `DerivedHandle.set` unwraps a snapshot taken in render.
  - A write to state that another component reads no longer gives this one a new handle, which kept React Compiler from skipping work. `useStandIn` no longer calls getters twice, `standIn` keeps `this` on the live object, and `tracked` drops the dependencies of a branch that was not taken.
  - Compiler: type wrappers (`fn!()`, `(fn as Fn)()`, `satisfies`, `<T>x`) are looked through at call sites, in local functions and for `$$fresh`, and only on rune bindings. `$$scope` and the runtime names cannot collide with your own; `hoist` keeps generics and the arity of `forwardRef`. A render prop such as `onRender={() => <b>{store.x}</b>}` tracks its keys; `<ui.Button />` with shared `ui` works; a default or an object literal that holds a hook result is fresh. `import type * as`, `export type { derived }`, accessor fields, constructor parameter properties, computed accessor pairs and a `BigInt` `n++` statement compile. A `$derived` field that reads a window value, a `reactivity` import or a barrel to shared state is an error.
  - Bundlers: comments in imports no longer confuse the scan for shared state; `@re-runes/react/reactivity/window` re-exported through a barrel and symlinked workspaces are followed; `.cjs` and `.cts` are scanned; Vite 5 (`handleHotUpdate`) and Windows paths work, and the watch tables are pruned. `withReRunes` supports Next.js 15.0 to 15.2 (`experimental.turbo`), config functions and source maps from earlier loaders.
  - `useSearchParam().set()` batches consecutive writes and skips ones that change nothing. `createQuery` applies options at once, reads them once on mount, and warns when it is created with no owner; `invalidates` keys are snapshots.
  - ESLint: `no-snapshot-mutation` sees an alias of a snapshot, `no-factory-in-render` knows `persisted`, `searchParam`, `entryState` and `createContextStore` (also through a barrel or a namespace), and neither flags Next.js route handlers (`GET`, `POST`).
  - In development, a warning names the cause when two copies of `@re-runes/react` are loaded.
  
  Internals: `transform/index.ts` is split into `names`, `types`, `syntax` and `preflight`. The output is the same.
- Updated dependencies [0ecf8b6]
  - @re-runes/core@0.9.0

## 0.7.0

### Minor Changes

- Released together with `@re-runes/angular`. Nothing changes in this package.
- The README of this package is its own file (React only, with links that work on npm), no longer a copy of the repository's, which now covers all three frameworks. Nothing else changes.
- Released together with `@re-runes/vue`, the new Vue package. Nothing changes in this package.

## 0.6.4

### Patch Changes

- The runtime that has no React in it is now its own package, `@re-runes/core`, which `@re-runes/react` depends on. Nothing changes for users: every entry of `@re-runes/react`, `./reactivity`, `./reactivity/window` and `./devtools` included, has the same exports. `package.json` now lists the entries that check, on the server, whether a request is rendering under `sideEffects`, where it said that nothing has side effects, so that a bundler cannot drop that check.

## 0.6.3

### Patch Changes

- New docs page, [Recipes](docs/recipes.md): undo and redo with `$state.snapshot`, and a `reaction(expression, run)` in a few lines, as MobX has. Both are run by the tests and need no new API. Also a note on the Redux DevTools messages that `devtools` reads, which were checked against the extension's source.

## 0.6.2

### Patch Changes

- The website generator gives each page a canonical link, Open Graph tags and a description taken from the page, so search engines and link previews show more than the title.

## 0.6.1

### Patch Changes

- In development, a warning when a component reads an object that keeps an instance with state, such as another store, in a plain field. A component does not follow an instance through a plain field, so it would not update when that instance changes, and a `$derived` field that reads through one did so without any warning. The warning names the field and says to declare it with `$state.raw`, in place of the general warning about reads a component does not follow. New guide: [Classes](docs/classes.md), with how to build an app's state from classes.

## 0.6.0

### Minor Changes

- In development, a warning when a component reads shared state that it does not follow, so that it will not update when the state changes: a component from a package or a file with no runes that renders under one with runes, or a class instance that came in through props, `useState` or `useRef`. It names the key and is shown once for each state and key. It does nothing in production, and sees nothing when no component with runes is rendering.

## 0.5.0

### Minor Changes

- Export `batch(fn)`: effects under `$effect.root` run once after `fn` for all the writes in it, and `batch` returns what `fn` returns. A component that reads state through a method of an exported function, such as `useStore.getState()` on a store hook, now updates when that state changes. A cycle of effects is now cut at the effect that writes, so an effect that only reads the state keeps updating.

## 0.4.2

### Patch Changes

- Use a full-width banner as the README header, so the npm page shows it. No code changes.

## 0.4.1

### Patch Changes

- 8eceacc: Fix a stack overflow when a plain object that holds itself (`a.b.c === a`) was given to `$state` and read while rendering. Within one state, an object met again below itself is now the proxy above it.

## 0.4.0

### Minor Changes

- e3c1b21: Add `getAbortSignal()`, as in Svelte: inside a `$derived.by`, `$effect` or `$effect.pre`, an `AbortSignal` that aborts when it runs again or the effect is disposed (an effect's, before its cleanup). It throws anywhere else, naming where it can be called.
- 385cb52: Add `devtools(state, { name })` in the new `@re-runes/react/devtools`: sends a snapshot of a `$state` object, array or class instance to the Redux DevTools extension after each change, and applies a jump in time, rollback or reset back to it. It does nothing in production, on the server or without the extension.
- 0640e53: Add `entryState(name, initial)` to `@re-runes/react/reactivity`: `$state` tied to the current history entry, as SvelteKit's snapshots are. It is kept in `sessionStorage` under the entry's key (from the Navigation API), so Back, Forward and a reload find it, and a new entry starts from `initial`. Without the Navigation API it is plain state.
- 08b5c6f: Add `persisted(key, initial, options?)` to `@re-runes/react/reactivity`: `$state` kept in `localStorage` or `sessionStorage`, written after each change, updated when another tab writes it, with `serialize`, `deserialize`, `version` and `migrate`. On the server and while hydrating it is `initial`, so the HTML matches.
- df393d1: Add state in the URL's search parameters. `searchParam(name, { default, parse, serialize, history })` in `@re-runes/react/reactivity` is a variable on `?name=…` for pages without a router, kept in step across components and with Back and Forward. `useSearchParam` in the new `@re-runes/react/next/navigation` does the same through the Next.js App Router, so server rendering sees the same value. `next` is an optional peer dependency.

## 0.3.0

### Minor Changes

- ea34e4d: A component re-renders only for the keys of shared state it reads: one that shows `app.theme` no longer renders again when `app.items` changes, and the same holds for the `$state` fields of a shared class instance. The plugin finds the keys when it compiles the component. A component that passes the object on, spreads it, reads a key it computes, or reads a getter, a method or a `$derived` field still follows all of it, as do arrays and reactive built-ins.

## 0.2.0

### Minor Changes

- e20cad3: Add `createSubscriber` and `MediaQuery` to `@re-runes/react/reactivity`, and `@re-runes/react/reactivity/window` with `innerWidth`, `innerHeight`, `outerWidth`, `outerHeight`, `scrollX`, `scrollY`, `screenLeft`, `screenTop`, `devicePixelRatio` and `online`, as in Svelte. They listen to the browser only while something reads them. On the server and while hydrating, a `MediaQuery` gives its fallback and the window values `undefined`, so the HTML matches.
- e20cad3: Fewer known limits:
  
  - A component now updates with what the functions it calls read: `{getTotal()}`, `{counter.count()}`, also on what `useFactory` returns. The ESLint rule `no-shared-call-in-render` is deprecated, reports nothing and is no longer in `recommended`.
  - An exported array of state objects, and getters deeper inside an exported object, are followed too.
  - `indexOf`, `includes` and `lastIndexOf` of state arrays, and the keys of `ReactiveMap` and `ReactiveSet`, find the item that a value from render stands for.
  - A `$derived` in a component is no longer computed again on every render without React Compiler.
  - `$inspect.trace()` logs why an effect or a derived runs.
  - In development, a write to shared state while a component renders throws, a built-in `Map` or `Set` in `$state` gets a warning, and a component declared below the top level that reads shared state, or a reactive `Map` or `Set` in a plain field of a class with runes, is a compile error.
- 08491e0: Add `@re-runes/react/query`: `createQuery` and `createMutation` take TanStack Query's options as a function that follows state, and give a result that is read like state, with no hook. `invalidates` fetches queries again after a mutation, and `mutate` sends a plain copy of `$state`. On the server nothing is fetched. `@tanstack/react-query` 5.1 or later is an optional peer dependency.

## 0.1.1

### Patch Changes

- Published from GitHub Actions with npm trusted publishing, so each version carries provenance. No change to the library.

## 0.1.0

### Minor Changes

- 133cbb6: First release: `$state`, `$derived` (also assignable), `$effect` and `$inspect` for React 19, with runes in class fields, shared state in `*.rune` files, reactive `Map`, `Set`, `Date` and `URL`, stores per request, server rendering and Server Components, plugins for Next.js, Vite, Rollup, esbuild, webpack and Rspack, and an ESLint plugin.
