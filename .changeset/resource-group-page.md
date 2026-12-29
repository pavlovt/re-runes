---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

`resourceGroup(name, { clearOnRestore, tabs })`: `clearOnRestore: true` clears the group when the browser shows the page again from its back/forward cache, and `tabs: 'my-app/visitor'` passes each `clear()` of the group on to the groups with that name in the other tabs of the origin. Without them nothing changes.
