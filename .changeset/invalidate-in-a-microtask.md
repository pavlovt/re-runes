---
'@re-runes/core': patch
'@re-runes/react': patch
'@re-runes/vue': patch
'@re-runes/angular': patch
---

`resource`: the request of `invalidate()` is sent in a microtask after the call, as that of `clear()` is. Several calls make one request, a `set()` that follows makes none, and nothing is sent if the last reader has gone by then. `loading` changes at once, as before. A test that counts requests right after `invalidate()` has to wait for that microtask.
