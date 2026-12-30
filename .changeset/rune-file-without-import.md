---
'@re-runes/core': patch
---

Vite: a shared rune file in a workspace package without the framework builds when it imports nothing from `@re-runes/core/runes` itself, such as one that only does `export const shop = new Shop()`. The package that the compiler imports for it is now looked up from the app for every file of the project (pnpm).
