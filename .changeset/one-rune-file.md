---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

One rune file for React, Vue and Angular: import from `@re-runes/core/runes`, `@re-runes/core/runes/reactivity` and `@re-runes/core/runes/reactivity/window`, and the plugin or builder of each app reads the import as one of its own package. A store that several apps share is no longer written once for each. It holds what all three packages have.

An app of React or Angular that is bundled with esbuild or webpack and uses `ReactiveMap` and no `persisted` is about 1.1 kB (gzip) smaller.
