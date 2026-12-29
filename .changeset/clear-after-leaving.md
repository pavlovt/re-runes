---
'@re-runes/core': patch
'@re-runes/react': patch
'@re-runes/vue': patch
'@re-runes/angular': patch
---

`resource`: `clear()` just after going to another page no longer sends a request for the page that was left, only to abort it. The request for what is still read is now sent in a microtask after `clear()`, not inside the call; `current` and `loading` change at once, as before. A test that counts requests right after `clear()` has to wait for that microtask.
