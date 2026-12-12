# @re-runes/angular

## 0.7.0

### Minor Changes

- First release: Svelte 5 runes for Angular 22. `$state`, `$state.raw`, `$state.snapshot`, `$derived`, `$derived.by`, `$effect`, `$effect.pre`, `$effect.root` and `$inspect` in components, services, classes and `*.rune.ts` files, on Angular's own signals, so templates, `computed` and `input()` follow them. Builders (`@re-runes/angular:application` and `:dev-server`, set by `ng add @re-runes/angular`) compile them. `@re-runes/angular/reactivity` has `ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL`, `ReactiveURLSearchParams`, `persisted`, `searchParam`, `MediaQuery` and `createSubscriber`; `/reactivity/window` the window values. `provideRunes()` is for hydration and `@re-runes/angular/server` has `provideRunesServer()`, the request guard.
- Not in this release: other builders (`ng test`, webpack), `$effect.tracking`, `$inspect.trace`, `entryState` and `devtools`. See the README.
