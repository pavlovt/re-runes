---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

A rune file for several frameworks can use another package's entry for re-runes. `import { bind } from 'torioki/re-runes'` is read as `torioki/re-runes/react`, `torioki/re-runes/vue` or `torioki/re-runes/angular`, whichever framework the app has, as `@re-runes/core/runes` is read as the app's own package. It holds for every `<package>/re-runes`; a relative path is left alone. With torioki it needs 0.31 or later.
