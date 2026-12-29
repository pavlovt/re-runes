---
'@re-runes/core': patch
'@re-runes/react': patch
'@re-runes/angular': patch
---

A `$derived` that is assigned, such as a draft that a visitor types over (`let draft = $derived(search.label())`), loses the assigned value only when something that it read changes, as in Svelte.

- **React.** Any change of a class instance, or of an object of a `$state` list used as a whole (`$derived(describe(todo))`), reset it, also of a field that it did not read. And another instance or item that gives the same value did not reset it; now it does.
- **Angular.** Any change inside a `$state` object, a `ReactiveMap` or a `ReactiveSet` that it read reset it, also of another field or key.

The compiled form of an assigned `$derived` changed: code that was compiled by an earlier version, such as a library that ships compiled output, has to be compiled again.

A plain object that is not state is still told by the value that was read of it. In React, an object of a `$state` list that is used only through a function or another `$derived` of the component still counts as a whole. Both are in the docs, under "Overriding a derived value".
