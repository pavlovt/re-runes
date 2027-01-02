---
'@re-runes/core': patch
'@re-runes/react': patch
---

An object with large plain data in it, which a function gives to a component, is no longer gone through on each render: the lists in it are looked through for state once, and an object that `$state.raw` holds is too.
