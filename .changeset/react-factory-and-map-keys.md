---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/angular': minor
---

A component now updates for a change inside an object key of a `ReactiveMap`, as it does for a value of it or an item of a `ReactiveSet`.

**This can break code.** In a render, `keys()`, `entries()`, `forEach` and iteration now give an object key as a read-only snapshot, as they give a value, so a handler that writes to a key it took from a render (`[...map.keys()].map((p) => <button onClick={() => p.n++}>)`) now throws. In the handler, take the key from the map again, or use the state itself. In the same way, an effect that iterates entries runs again for a change inside a key, and one that writes to the keys it iterates must iterate `keys()`.

In Angular, what reads such a map runs again for a change inside an object key too. There an effect that writes into a key of a map it reads runs without end, also when it iterates `keys()`: read the map inside `untrack`, and the effect then does not run again when the map changes.

React: in the browser, a component without runes may write the state its own `useFactory` made while it renders. The warning for a plain `Map` or `Set` in state no longer names the React package in Vue and Angular.
