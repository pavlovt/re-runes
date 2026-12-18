# @re-runes/transform

## 0.11.1

No changes in this release.

## 0.11.0

### Minor Changes

- 66f5bf1: Vue: `$inspect.trace()` works as the first statement of an `$effect` or `$effect.pre`. It logs why the effect ran again, from what Vue reports to a watcher (development builds). In `$derived.by` it is still a compile error, and in Angular too. The compiler takes a `trace` option in a target.

## 0.10.0

No changes in this release.

## 0.9.0

### Minor Changes

- 6d42340: `$effect.tracking()` in Angular: `true` while a `computed`, an effect or a template reads it, `false` in a constructor, an event handler and inside `untrack`. It was a compile error. The compiler of `@re-runes/transform` takes a `tracking` option in its `Target` for a framework whose runtime exports `tracking()`; without it the error stays.

### Patch Changes

- 0ecf8b6: Fixes for the compiler of Vue and Angular (0.7.1): type wrappers (`!`, `as`, `satisfies`, `<T>`) around rune calls and local functions are looked through, and only on rune bindings; names that the compiler adds cannot collide with yours; `import type * as`, `export type { derived }`, accessor fields and constructor parameter properties compile.
- 3085db9: A rune assigned to a private field in the constructor (`this.#count = $state(0)`) is compiled in Vue and Angular. Before, the call was left as it was and ran as "$state is not defined" with no error from the compiler. The declaration `#count: number;` keeps its name and loses its type, as a public field's does.

## 0.7.0

### Minor Changes

- First release. The compiler that `@re-runes/vue` and `@re-runes/angular` use: it rewrites `$state`, `$derived`, `$effect` and `$inspect` into handles with `.value` (a Vue `ref`, an Angular signal), for a file that imports the framework's package. A `Target` says what is the framework's: its package, the module that generated code imports from, the helpers that come from the framework itself, and whether an instance is marked raw. Apps use it through a framework package, not directly.
