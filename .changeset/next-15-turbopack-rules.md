---
'@re-runes/react': patch
---

Next.js 15.0 to 15.2 with Turbopack: the app starts again when it has a rule of its own, with `loaders`, for a file type that `withReRunes` also handles. These versions refuse the list of two rules that was made, so both sets of loaders are now one rule, and re-runes sees the source as written.
