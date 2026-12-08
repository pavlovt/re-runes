---
'@re-runes/react': minor
---

Add `getAbortSignal()`, as in Svelte: inside a `$derived.by`, `$effect` or `$effect.pre`, an `AbortSignal` that aborts when it runs again or the effect is disposed (an effect's, before its cleanup). It throws anywhere else, naming where it can be called.
