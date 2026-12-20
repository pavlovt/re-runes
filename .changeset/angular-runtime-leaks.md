---
'@re-runes/angular': patch
---

Fixes for repeated work and a leak in the Angular runtime, from the audit of 0.13.0 (NG-7, NG-8):

- A value that Angular follows through the bridge (`ReactiveMap`, `ReactiveSet`, `persisted`, `searchParam`, `MediaQuery`, the window values) no longer makes a deep copy for each read. The copy is made once for each change. Before, 200 `get`s on a map of 200 entries made 40,000 copies.
- The `searchParams` of a `ReactiveURL` stop following when the component or service that made the URL is destroyed. Before, one watcher was left for each one.
- `provideRunes()` stops hydrating, and leaves no unhandled rejection, when the app never becomes stable.
- A `resource` whose source reads a `computed` signal no longer runs the source again when a change leaves that `computed` as it was. A source that reads a plain signal directly still runs twice for each change.
- `searchParam('q', { default: null })` type checks, as it does in core.
- The limits page says that values made at module level never stop following.
