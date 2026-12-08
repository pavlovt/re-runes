---
'@re-runes/react': minor
---

Add `createSubscriber` and `MediaQuery` to `@re-runes/react/reactivity`, and `@re-runes/react/reactivity/window` with `innerWidth`, `innerHeight`, `outerWidth`, `outerHeight`, `scrollX`, `scrollY`, `screenLeft`, `screenTop`, `devicePixelRatio` and `online`, as in Svelte. They listen to the browser only while something reads them. On the server and while hydrating, a `MediaQuery` gives its fallback and the window values `undefined`, so the HTML matches.
