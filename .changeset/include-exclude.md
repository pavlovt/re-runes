---
'@re-runes/react': minor
---

`reRunes({ include, exclude })`, and `withReRunes(config, { include, exclude })` for Next.js: which files are compiled. Each takes a path, a regular expression, or a list of them.

An import that only the event handlers of a component use is no longer read while it renders. This also goes for a handler that is a function of its own (`const save = () => …`, `onClick={save}`). A prop whose name starts with `onRender` does not count as an event handler.
