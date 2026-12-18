# @re-runes/vue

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
