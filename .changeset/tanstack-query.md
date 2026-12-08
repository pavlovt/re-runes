---
'@re-runes/react': minor
---

Add `@re-runes/react/query`: `createQuery` and `createMutation` take TanStack Query's options as a function that follows state, and give a result that is read like state, with no hook. `invalidates` fetches queries again after a mutation, and `mutate` sends a plain copy of `$state`. On the server nothing is fetched. `@tanstack/react-query` 5.1 or later is an optional peer dependency.
