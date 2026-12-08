---
'@re-runes/react': minor
---

Add `devtools(state, { name })` in the new `@re-runes/react/devtools`: sends a snapshot of a `$state` object, array or class instance to the Redux DevTools extension after each change, and applies a jump in time, rollback or reset back to it. It does nothing in production, on the server or without the extension.
