# @re-runes/angular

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
