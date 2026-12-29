---
'@re-runes/core': patch
'@re-runes/react': patch
'@re-runes/vue': patch
'@re-runes/angular': patch
---

`resource`: the request that `clear()` makes for what is still read is now sent in a microtask after the call, not inside it, and not at all if the last reader has gone by then. In React, going to another page and then calling `clear()` no longer sends a request for the page that was left, as long as React renders the next page at once: a route that changes in a transition, or later, still sends it. In Vue the same holds for a resource made in the page's `setup`. In Angular, and for a resource made at module level in Vue, the request is still sent.

`current` and `loading` change at once, as before. A test that counts requests right after `clear()` has to wait for that microtask.
