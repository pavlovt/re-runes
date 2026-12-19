# @re-runes/vue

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
