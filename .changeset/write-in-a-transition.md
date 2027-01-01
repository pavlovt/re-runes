---
'@re-runes/core': minor
'@re-runes/react': minor
---

React: a write to state in a timer or after an `await` no longer starts an unfinished transition over. If the render of a route change caused such a write, the transition started over again and again until React forced it after about 5 seconds. React now gives a write the priority of a `setState` in the same place: at once in an event or `flushSync`, and in a task of its own anywhere else (a timer, a promise, a `useEffect`, a `WebSocket` or an observer). What an app or its tests can see of it: after such a write the page changes in the next task, together with any `setState` beside it, and not in the next microtask; two such writes with only an `await` between them can come in one render; and a later `flushSync(() => {})` no longer brings it forward (a write inside `flushSync` is rendered at once, as before). A test without `act` that looks at the page before that has to wait: use `act`, `findBy` or `waitFor`.
