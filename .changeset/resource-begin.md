---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

`resource.begin()` and `resourceGroup.begin()` give a write its place in the order before its request is sent. `set()` of what they give writes the answer and returns `true`, or writes nothing and returns `false` when a write that began later has written, or when the resource or its group was cleared since. The late answer of an older mutation no longer replaces a newer one, and the answer for a user who has left is not shown to the next.
