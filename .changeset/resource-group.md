---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

`resourceGroup(name)` and the `groups` option of `resource`: a group invalidates or clears all of its members, so that a write or a sign-out does not list them by name. A group does not keep its members in memory, and has none on the server.
