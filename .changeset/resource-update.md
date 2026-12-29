---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

`resource.update(fn)` changes a part of the answer that is kept, such as a price that the server pushed. Unlike `set()`, it does not make the answer fresh, and it lets a request that is running finish and replace it. Without an answer it does nothing.
