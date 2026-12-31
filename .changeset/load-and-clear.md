---
'@re-runes/core': patch
---

`load()` of a resource that `clear()` cuts off no longer gives what was asked for after it, so a caller from before a sign-out does not get the next user's answer. It gives `undefined`, and `load({ throw: true })` rejects with an `AbortError`.
