---
'@re-runes/react': minor
---

A component re-renders only for the keys of shared state it reads: one that shows `app.theme` no longer renders again when `app.items` changes, and the same holds for the `$state` fields of a shared class instance. The plugin finds the keys when it compiles the component. A component that passes the object on, spreads it, reads a key it computes, or reads a getter, a method or a `$derived` field still follows all of it, as do arrays and reactive built-ins.
