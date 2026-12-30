---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

`ReactiveValue` is exported from the `reactivity` entry of every package: a value read from outside, with `current`, a listener that runs only while something follows it, and a fallback for the server. It is what `MediaQuery` and the window values are built on. `ReactiveMap` has `getOrInsert` and `getOrInsertComputed` on every engine and in its types, also where the engine's `Map` has none yet.
