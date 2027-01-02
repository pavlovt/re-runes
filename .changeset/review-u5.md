---
'@re-runes/react': patch
'@re-runes/core': patch
---

State that is read by a computed key: a component no longer throws when a function declaration that reads the state is called above the line that makes the key, or when a key beside another is a `bigint`. `map['get'](key)` beside `map.get(key)` is followed too, and keys that only thrown-away renders asked for are dropped again.
