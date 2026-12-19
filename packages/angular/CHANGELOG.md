# @re-runes/angular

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
