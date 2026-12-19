# @re-runes/react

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
