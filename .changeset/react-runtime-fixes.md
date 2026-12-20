---
'@re-runes/react': patch
---

- A `$derived` in a Server Component is no longer stale. It is computed once and again when what it read is written, as in the browser, and this now includes a deep write to a `$state` array or object, a write to state from `useFactory`, and a value assigned to the `$derived` itself. `$effect.tracking()` stays `false` there.
- A mutation that settles between the render and the effect that subscribes to it, or while an `<Activity>` is hidden, now shows its result. Queries read their result when they subscribe too, and a component renders again only if the result is different.
- A `[state, actions]` tuple from `useFactory`, `useFactory(() => [proxy({ n: 0 }), { inc }])`, re-renders when the state changes, and the state in it can be written in a handler. An array that holds state is followed like an object that holds it, and the warning about an unfollowed instance no longer appears for it.
- State that refers back to itself, such as a parent link (`A = { b: B, c: state }` and `B = { a: A }`), is followed by every component that uses it, not only the first one to render.
- In development, a server render that reads the client from `setQueryClient()` warns that every request shares it, once for each client that is set. Pass `client` in the options of the query, from a client made for each request. Nothing throws.
