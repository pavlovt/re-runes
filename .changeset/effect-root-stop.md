---
'@re-runes/angular': minor
'@re-runes/vue': minor
---

`stop()` of `$effect.root` now stops the effects first and then runs the root's own cleanup, as `@re-runes/react` and `@re-runes/core` do. Before, the root's cleanup ran first; change a cleanup that expects the effects to be still running.

In Angular, `stop()` also runs once, goes on when a cleanup throws (the first error is thrown), and the effects that were made are stopped when the function of `$effect.root` throws.
