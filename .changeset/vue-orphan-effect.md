---
"@re-runes/vue": patch
---

Vue: in development, an `$effect` or `$effect.pre` that is made where no component or scope owns it (at module level outside `$effect.root`, in an event handler, or after an `await`) warns that it never stops. Svelte throws `effect_orphan` for the same case.
