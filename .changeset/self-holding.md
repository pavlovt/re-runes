---
'@re-runes/react': patch
---

Fix a stack overflow when a plain object that holds itself (`a.b.c === a`) was given to `$state` and read while rendering. Within one state, an object met again below itself is now the proxy above it.
