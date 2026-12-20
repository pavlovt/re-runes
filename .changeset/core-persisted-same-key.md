---
'@re-runes/core': patch
---

Two `persisted` with the same storage and key in one page now hear each other. A change that one writes is read by the other, as if it came from another tab, so the second one no longer shows an old value and no longer writes it back over the first. Also fixed: `searchParam` can be set on a page whose path begins with `//`, `snapshot` of a `ReactiveURL` is a `URL` and not a string, and `devicePixelRatio` no longer throws where `window.matchMedia` is missing.
