---
'@re-runes/vue': minor
---

The request guard on the server refuses more in Vue, from the audit of 0.13.0 (SEC-1, SEC-3).

- State that a module body makes is now module state, also when the body first runs while a request renders (a lazy import, a `require` in `setup`). Before, a later write in a render was allowed, and could show one user's data to another. The plugin marks the body of each file that imports a rune or `@re-runes/vue/reactivity` when it builds for the server (`moduleStart`, `moduleEnd`, `moduleWait` and `moduleResume` come from `@re-runes/vue/guarded`). A top-level `await` is supported. A `.vue` file is not marked.
- `ReactiveMap` and `ReactiveSet` are guarded on the server: a write to one that was made before the request is refused while a request renders. Before, it was allowed.
- What a read gives is guarded too: `map.get(id)`, `.values()`, `.entries()`, `for...of`, `forEach`, `find`, `filter`, `map` and the like give items that refuse a write, so `store.users.get(id).name = 'x'` in a render is refused. A getter that writes, `Object.setPrototypeOf` and `Object.preventExtensions` are refused. Breaking for code that wrote to module state this way during a render and was not refused.
- `getOrInsert` and `getOrInsertComputed` of a `Map` in state are refused only when the key is missing. `ref(existingRef)` gives that ref, as Vue does.
- Not reached, and written in the Vue limits: `toRaw` and `markRaw`, a `shallowRef` inside state, a `reactive` imported from `vue`, a `v-for` over an array, a plain `<script>` block, and state made after an `await` inside an async helper.
