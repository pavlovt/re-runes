---
'@re-runes/vue': minor
---

The request guard on the server. The Vite plugin compiles state with a check on every write when Vite builds for the server (`ssr`), and `createSSRApp(App).use(runesServer)` (from `@re-runes/vue/server`) marks the request: a write to state that a module made, while the request renders, throws, as in `@re-runes/react` and `@re-runes/angular`. A build for the browser is not changed. New entries `@re-runes/vue/server` and `@re-runes/vue/guarded`; the plugin's `transform` takes `{ ssr }`.

`$effect.tracking()` works in Vue: `true` while an effect, a `$derived`, a `watch` source or a render reads it, `false` elsewhere and inside `untrack`.
