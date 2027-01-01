---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

A client of `bindResource` or `bindPages` may have `isOld(call, at)`: whether the answer of a call, asked for at `at`, is old. With it an answer that the client dropped while nothing read the resource is shown with `loading: true` from the first render, where it was `false` and then `true`. It is optional: a client without it works as before.
