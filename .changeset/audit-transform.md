---
'@re-runes/transform': patch
---

Fixes for the compiler of Vue and Angular (0.7.1): type wrappers (`!`, `as`, `satisfies`, `<T>`) around rune calls and local functions are looked through, and only on rune bindings; names that the compiler adds cannot collide with yours; `import type * as`, `export type { derived }`, accessor fields and constructor parameter properties compile.
