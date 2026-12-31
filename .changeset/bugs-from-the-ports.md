---
'@re-runes/core': patch
'@re-runes/react': patch
---

Fixes found in ports of three apps:

- `resource`: `load()` gives its answer also when the last reader leaves while it runs, and `invalidate()` during a `load()` that nothing reads marks its answer stale.
- `resource`: `load()` and `refetch()` send a request also when they move the source to an answer that is kept and fresh.
- `resource`: no false "does not follow that state" warning for state that only the source reads.
- `persisted`: a value is written again after `localStorage.clear()`.
- React: a parameter with a default after an optional one no longer compiles to invalid TypeScript.
