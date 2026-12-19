---
'@re-runes/core': patch
'@re-runes/angular': patch
---

The errors that re-runes throws about a cache key that is not JSON (`resource()`), and about `devtools(state)` without state, now carry the original error as `cause`.
