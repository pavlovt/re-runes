---
'@re-runes/react': patch
---

- A `$derived` in a Server Component is no longer stale. On the server it computes on each read, so a write to a `$state` array or object, or to state from `useFactory`, between two reads shows in the second. `$effect.tracking()` stays `false` there.
- A mutation that settles between the render and the effect that subscribes to it, or while an `<Activity>` is hidden, now shows its result. Queries read their result when they subscribe too.
- A `[state, actions]` tuple from `useFactory`, `useFactory(() => [proxy({ n: 0 }), { inc }])`, re-renders when the state changes. An array that holds state is followed like an object that holds it, and the warning about an unfollowed instance no longer appears for it.
- State that refers back to itself, such as a parent link (`A = { b: B, c: state }` and `B = { a: A }`), is followed by every component that uses it, not only the first one to render.
- In development, a server render that reads the client from `setQueryClient()` warns that every request shares it. Pass `client` in the options of the query, from a client made for each request. Nothing throws.
