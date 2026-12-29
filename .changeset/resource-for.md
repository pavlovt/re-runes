---
'@re-runes/core': minor
'@re-runes/react': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

`resource.set(value, { for })` and `update(fn, { for })` write the answer of the source value that `for` names, and show it only if it is the current one. An answer that comes after the user went to another page no longer lands on that page. `for` is typed by what the source gives: `Resource` has a third type parameter for it, with a default, so an annotation such as `Resource<Todo[]>` compiles as before.
