---
'@re-runes/core': minor
'@re-runes/react': minor
---

React: a write to state in a timer or after an `await` no longer starts an unfinished transition over. If the render of a route change caused such a write, the transition started over again and again until React forced it after about 5 seconds. React now gives a write the priority of a `setState` in the same place: at once in an event or `flushSync`, and in a task of its own anywhere else (a timer, a promise, a `useEffect`, a `WebSocket` or an observer). A test without `act` that looks at the page a microtask after such a write has to wait for it.
