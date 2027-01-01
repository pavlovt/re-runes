---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

Two options for server data:

- `refetchOnReconnect` of `resource` and `pages`: a stale answer is fetched again when the network returns, and not when the tab is shown. `refetchOnFocus` still does both, unless `refetchOnReconnect` is `false`.
- `max: 0` of `keyed` keeps no resource that nothing reads: one goes with its last reader, so a list starts at its first page each time it is opened. `0` was taken as `1`. In Vue and Angular, where nothing says that a reader has gone, it drops only what was never read.
