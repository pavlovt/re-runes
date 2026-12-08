---
'@re-runes/react': minor
---

Fewer known limits:

- A component now updates with what the functions it calls read: `{getTotal()}`, `{counter.count()}`, also on what `useFactory` returns. The ESLint rule `no-shared-call-in-render` is deprecated, reports nothing and is no longer in `recommended`.
- An exported array of state objects, and getters deeper inside an exported object, are followed too.
- `indexOf`, `includes` and `lastIndexOf` of state arrays, and the keys of `ReactiveMap` and `ReactiveSet`, find the item that a value from render stands for.
- A `$derived` in a component is no longer computed again on every render without React Compiler.
- `$inspect.trace()` logs why an effect or a derived runs.
- In development, a write to shared state while a component renders throws, a built-in `Map` or `Set` in `$state` gets a warning, and a component declared below the top level that reads shared state, or a reactive `Map` or `Set` in a plain field of a class with runes, is a compile error.
