---
'@re-runes/core': patch
'@re-runes/react': patch
---

Two fixes found by attacking a ported app:

- React: with React Compiler, or a `useMemo` around the call, a component that calls `family.of(id)` or a function of a rune file with another argument follows what the new call read, also under StrictMode and when the component sets state while it renders. It went on following the old one, so a new member of a family stayed loading.
- `keyed`: more keys than `max` in a first render that takes longer than a second are one request each. Some were asked for twice.
