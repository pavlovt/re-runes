# @re-runes/transform

## 0.7.0

### Minor Changes

- First release. The compiler that `@re-runes/vue` and `@re-runes/angular` use: it rewrites `$state`, `$derived`, `$effect` and `$inspect` into handles with `.value` (a Vue `ref`, an Angular signal), for a file that imports the framework's package. A `Target` says what is the framework's: its package, the module that generated code imports from, the helpers that come from the framework itself, and whether an instance is marked raw. Apps use it through a framework package, not directly.
