---
'@re-runes/vue': patch
---

On a server, a child that writes an item of module state is refused also when the item came from `renderList`, or from the `v-for` of a component that a package ships compiled, if that package is in the server bundle.
