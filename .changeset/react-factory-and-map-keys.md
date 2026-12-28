---
'@re-runes/core': patch
'@re-runes/react': patch
---

A component now updates for a change inside an object key of a `ReactiveMap`, as it does for a value of it or an item of a `ReactiveSet`. In a render, `keys()`, `entries()`, `forEach` and iteration give the keys as read-only snapshots, so write to a key in a handler. React: a component without runes may write the state its own `useFactory` made while it renders. The warning for a plain `Map` or `Set` in state no longer names the React package in Vue and Angular.
