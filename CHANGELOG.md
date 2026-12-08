# @re-runes/react

## 0.3.0

### Minor Changes

- ea34e4d: A component re-renders only for the keys of shared state it reads: one that shows `app.theme` no longer renders again when `app.items` changes, and the same holds for the `$state` fields of a shared class instance. The plugin finds the keys when it compiles the component. A component that passes the object on, spreads it, reads a key it computes, or reads a getter, a method or a `$derived` field still follows all of it, as do arrays and reactive built-ins.

## 0.2.0

### Minor Changes

- e20cad3: Add `createSubscriber` and `MediaQuery` to `@re-runes/react/reactivity`, and `@re-runes/react/reactivity/window` with `innerWidth`, `innerHeight`, `outerWidth`, `outerHeight`, `scrollX`, `scrollY`, `screenLeft`, `screenTop`, `devicePixelRatio` and `online`, as in Svelte. They listen to the browser only while something reads them. On the server and while hydrating, a `MediaQuery` gives its fallback and the window values `undefined`, so the HTML matches.
- e20cad3: Fewer known limits:
  
  - A component now updates with what the functions it calls read: `{getTotal()}`, `{counter.count()}`, also on what `useFactory` returns. The ESLint rule `no-shared-call-in-render` is deprecated, reports nothing and is no longer in `recommended`.
  - An exported array of state objects, and getters deeper inside an exported object, are followed too.
  - `indexOf`, `includes` and `lastIndexOf` of state arrays, and the keys of `ReactiveMap` and `ReactiveSet`, find the item that a value from render stands for.
  - A `$derived` in a component is no longer computed again on every render without React Compiler.
  - `$inspect.trace()` logs why an effect or a derived runs.
  - In development, a write to shared state while a component renders throws, a built-in `Map` or `Set` in `$state` gets a warning, and a component declared below the top level that reads shared state, or a reactive `Map` or `Set` in a plain field of a class with runes, is a compile error.
- 08491e0: Add `@re-runes/react/query`: `createQuery` and `createMutation` take TanStack Query's options as a function that follows state, and give a result that is read like state, with no hook. `invalidates` fetches queries again after a mutation, and `mutate` sends a plain copy of `$state`. On the server nothing is fetched. `@tanstack/react-query` 5.1 or later is an optional peer dependency.

## 0.1.1

### Patch Changes

- Published from GitHub Actions with npm trusted publishing, so each version carries provenance. No change to the library.

## 0.1.0

### Minor Changes

- 133cbb6: First release: `$state`, `$derived` (also assignable), `$effect` and `$inspect` for React 19, with runes in class fields, shared state in `*.rune` files, reactive `Map`, `Set`, `Date` and `URL`, stores per request, server rendering and Server Components, plugins for Next.js, Vite, Rollup, esbuild, webpack and Rspack, and an ESLint plugin.
