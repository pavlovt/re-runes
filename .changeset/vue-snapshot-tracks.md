---
'@re-runes/vue': patch
---

`$state.snapshot(x)` follows the state: a template or a `computed` that shows a snapshot re-runs when `x` changes, as in Svelte and in `@re-runes/react`. Before, it read through `toRaw` and went stale.
