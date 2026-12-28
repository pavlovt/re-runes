# What can break code or a setup since 0.1.0 (M60, input for the migration page)

Collected from the five changelogs and the unreleased changesets on 2026-12-28 by a reader agent. Not checked against the code: verify each entry before it goes on a page. Renames or removals still to be made before 1.0 are not here.

| version | packages | what changed | what to do |
| :-- | :-- | :-- | :-- |
| 0.2.0 | react | In development, a write to shared state during render throws; a component below the top level that reads shared state, or a reactive Map or Set in a plain class field, is a compile error | Move writes out of render; move the declarations |
| 0.2.0 | react | ESLint `no-shared-call-in-render` is deprecated, reports nothing and left `recommended` | nothing |
| 0.9.0 | core | `Object.freeze`, `seal`, `preventExtensions` and `setPrototypeOf` on `$state` throw a TypeError | Do not call them on state |
| 0.9.0 | react | A `$derived` that reads a window value, a reactivity import or a barrel to shared state is a compile error | Move the read out of `$derived` |
| 0.10.0 | vue | In a server build, a write to module state during a render throws | Do not write shared state while rendering |
| 0.10.0 | angular | The parallel TypeScript compile stays on; type errors are reported from the worker | Check how build errors are read |
| 0.11.2 | transform, vue | `$state` or `$derived` in a constructor that is not a plain `this.name = …` is a compile error | Write `this.name = $state(...)` |
| 0.11.2 | transform, vue | Runes in the plain `<script>` of a component that also has `<script setup>` are a compile error | Move them to `<script setup>` |
| 0.13.0 | core, react, vue, angular | `resource`: a rejection with `undefined` sets `error` to an Error; `load()` waits for the newest request | Check reads of `error` and `load()` |
| 0.13.0 | core, react, vue, angular | `resource`: a fetcher alone follows no state, and may not call `getAbortSignal()` | Pass the state as the source; use `ctx.signal` |
| 0.13.0 | core, react, vue, angular | `resource`: source values with no JSON form are refused; cache keys of `undefined`, `NaN` and `Infinity` changed | Use values with a JSON form |
| 0.13.0 | react | The types of `resource` need TypeScript 5.4 | Upgrade TypeScript |
| 0.13.0 | transform, vue, angular | `typeof n` of a rune in a type is the type of `n.value` in the output | Adjust such annotations |
| 0.13.0 | react, vue, angular | The adapters depend on `@re-runes/core` and `transform` at the exact version | Keep the versions equal |
| 0.13.0 | angular | TypeScript peer range is `>=5.9 <7` | Use TypeScript below 7 |
| 0.14.0 | core, react, vue, angular | State made by a module body is module state: a write during a request's render is refused | Do not write it during render |
| 0.14.0 | core | `resource` refuses `RegExp`, `URLSearchParams`, `Error` and classes without own data; `max: NaN` means 50 | Use plain data as source values |
| 0.14.0 | core, angular | A method read from deep state is no longer bound to it | Call it on the object, or bind it |
| 0.14.0 | core | State holds the object behind a handle, not the handle: `state.x === handle` is false | Compare the object |
| 0.14.0 | angular | A signal read only by a cleanup no longer runs the effect or computed again | nothing |
| 0.14.0 | angular | No `$inspect` logs or development warnings in browser production builds | nothing |
| 0.14.0 | transform, vue, angular | A class field `$state` that reads a constructor parameter property is a compile error | Use `inject()`, or assign in the constructor |
| 0.14.0 | transform, vue, angular | A rune that is not called, and `$inspect(a).with` not called, are compile errors | Call them |
| 0.14.0 | vue | An assigned `$derived` value stands only until it is computed again | nothing |
| 0.14.0 | react | `persisted`, `resource`, `searchParam` or `entryState` at the top level of a plain file is a compile error | Rename to `.rune.ts`, or move into a function |
| 0.14.0 | react | `@tanstack/react-query` at least 5.8.2 (the Angular changelog repeats it, but Angular has no such peer) | Upgrade |
| next | core, react, angular | A `ReactiveMap` key read in render is a read-only snapshot (React); in Angular an effect that writes into a key of a map it reads runs without end | Take the key from the map again in a handler; in Angular read the map in `untrack` |
| next | angular, vue | `stop()` of `$effect.root` stops the effects before the root's cleanup | Change a cleanup that expects running effects |
| next | vue | Vue 3.5.12 or later | Upgrade Vue |
| next | react | `withReRunes` needs Next.js 15.0.4 or later | Upgrade Next.js |
| next | react, vue | The Vite plugins return a list of two plugins | Read the first item instead of `reRunes().name` |
| next | react | `./devtools` no longer exports `applyState`, `connectDevtools`, `DevtoolsState` | Use `devtools` |
| next | react | The ESLint rule `no-shared-call-in-render` is removed | Take it out of the config |
| next | vue | `@re-runes/vue/guarded` is now `@re-runes/vue/internal/guarded` | Build the server code again |
| next | core, react, vue, angular | `Persisted.reload()`, a function as its key, and `ReactiveURLSearchParams.attach` and `follow` are no longer public | nothing that a page named |
| next | vue | `@re-runes/vue/vite` no longer exports the type `ReRunesPlugin` | Use `ReturnType<typeof reRunes>` |
