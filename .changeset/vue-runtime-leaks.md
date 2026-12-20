---
'@re-runes/vue': patch
---

Fixes for leaks and repeated work in the Vue runtime, from the audit of 0.13.0 (VUE-1 to VUE-6):

- A `$derived` that is assigned no longer runs its function with no reader, and no longer leaves a watcher on its inputs when it is made outside a component. It is lazy, as a `$derived` is. An assigned value now stands only until the computation runs again, even if it gives the same value.
- A value that Vue follows through the bridge (`persisted`, `searchParam`, `MediaQuery`, the window values) no longer makes a deep copy for each read. The copy is made once for each change.
- The `searchParams` of a `ReactiveURL` stop following when the component that made the URL goes. Before, one watcher was left for each mount.
- `$effect.root`: the stop function can be called twice, and the effects stop if the function or the cleanup throws.
- `$state.snapshot` copies what `toJSON` returns, keeps a `RegExp`, a typed array and an `ArrayBuffer`, copes with a ref that holds itself, and keeps an own `__proto__` key as data.
- `devtools()` does nothing in production, also for state that is not reactive.
- The limits page says that values made at module level never stop following.
