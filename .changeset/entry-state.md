---
'@re-runes/react': minor
---

Add `entryState(name, initial)` to `@re-runes/react/reactivity`: `$state` tied to the current history entry, as SvelteKit's snapshots are. It is kept in `sessionStorage` under the entry's key (from the Navigation API), so Back, Forward and a reload find it, and a new entry starts from `initial`. Without the Navigation API it is plain state.
