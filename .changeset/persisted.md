---
'@re-runes/react': minor
---

Add `persisted(key, initial, options?)` to `@re-runes/react/reactivity`: `$state` kept in `localStorage` or `sessionStorage`, written after each change, updated when another tab writes it, with `serialize`, `deserialize`, `version` and `migrate`. On the server and while hydrating it is `initial`, so the HTML matches.
