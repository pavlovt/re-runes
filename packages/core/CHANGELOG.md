# @re-runes/core

## 0.7.0

### Minor Changes

- Used by `@re-runes/angular` as well as `@re-runes/vue`. Nothing changes for `@re-runes/react`.
- Released together with `@re-runes/vue`, the new Vue package, which is built on this runtime. Nothing changes for `@re-runes/react`.

## 0.6.4

### Patch Changes

- First release as a package of its own. It holds the signal graph, the proxies for `$state`, effects and their owners, the request guard, and the reactive built-ins and devtools that `@re-runes/react` passes on as `./reactivity`, `./reactivity/window` and `./devtools`. It knows no framework. Apps use it through a framework package, not directly.
