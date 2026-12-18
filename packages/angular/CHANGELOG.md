# @re-runes/angular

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
