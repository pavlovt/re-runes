---
'@re-runes/core': patch
'@re-runes/react': patch
---

More fixes found in ports of three apps:

- React: a component follows a family of `keyed` that is held in an object or a list, given by a function, or made by `useFactory`. It stayed at `loading` for ever.
- React: with React Compiler, a component that calls one function twice still follows both calls when the argument of one changes. What it calls stays the same function or client while nothing that it read has changed.
- React: an imported constant is left as it is written, so React Compiler accepts it in a `case`, as a computed key, as a default in a destructuring and in a `useMemo`.
- An imported object that refuses a symbol as a key, such as Vitest's stand-in for a CSS module or a mocked module, no longer breaks the render.
- A reader that comes while a `load()` runs joins its request, also when the client had dropped the kept answer before. It made two requests. For this, `follow` runs during a `load()` in the browser too.
- React: a render no longer goes through a large `$state.raw` list behind a function when it did not change.
