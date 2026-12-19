---
"@re-runes/react": patch
"@re-runes/vue": patch
"@re-runes/angular": patch
---

The adapters now depend on `@re-runes/core` (and, for Vue and Angular, `@re-runes/transform`) with an exact version, not `^`. The packages are released together and share state through core, so an install can no longer pair an adapter with a core of another version. `changeset version` keeps the pins in step.
