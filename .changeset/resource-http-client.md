---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

A resource bound to an HTTP client. `bindResource(client)` gives a `resource` whose source gives the call and that has no fetcher: `export const resource = bindResource(fetchClient({ baseURL: '/api' }))`, and then `resource<Todo[]>(() => ({ url: '/todos', query: { done: filter.done } }))`. `fetchClient(options)` is the client for plain `fetch`, with an `HttpError` for an answer that is not ok. A client is an object with `send(call, { signal })`, so axios, ky and others fit in a few lines, and [torioki](https://pavlovt.github.io/projects/torioki/docs/re-runes/) builds its `bind(api)` on it.

`follow`, a new option of `resource`: a function that runs while something reads the resource, to hear what makes its answers old (the cache of a client, a WebSocket, a `BroadcastChannel`) and call `invalidate()`, `set()` or `update()`.

React: the plugin compiles a component that reads a bound resource wherever the resource was made. A plain file that calls `bindResource`, or that imports another package's entry for re-runes (as `torioki/re-runes/react`), is followed like a barrel to a rune file.
