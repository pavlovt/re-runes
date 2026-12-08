# Known limits

What re-runes does not do, or does differently from what you might expect. Items marked **silent** give no error.

## Not supported yet

- `$inspect.trace`
- `$effect.tracking`
- assigning a `$derived`
- state per request on the server
- an ESLint plugin

## Components that do not update (silent)

- A plain call that reads shared state: `{getTotal()}`, or a method such as `{counter.count()}`. Use getters.
- State reached only through a `.tsx` or `.jsx` file, a package, `import()` or `require()`.
- An array of state objects exported as is, or a getter nested more than one object deep.
- State inside a built-in `Map` or `Set` (use the [reactive ones](reactivity.md)), a `$state.raw` value or an instance of a class without runes.
- A plain object held in a reactive `Map` or `Set` and changed inside.
- A reactive `Map`, `Set` and the like in a plain field of a class: declare the field with `$state`.
- A component that is not declared at the top level of its file and reads shared state.
- A getter, or a `$derived` field going through a function, that reads state outside its instance.
- An instance of a class that reaches a component through `useState`, `useRef`, `useMemo` or a parent without runes.
- Plain fields of an instance.

## Snapshots during render

- Writing to a value taken during render throws, for example `todo.done = true` inside `todos.map(…)`.
- `array.indexOf(value)` and `===` with a value from render can be wrong.
- In development, `structuredClone` of a value read during render throws. Use `$state.snapshot`.
- In a component, `$state(cart)` shares the object, while `$state(cart.items)` starts from a copy of what render saw.
- A write during render is not blocked.
- A render prop that a component without runes calls on its own can get live state instead of a snapshot (**silent**).
- If a child without runes suspends or throws, state can stay frozen until the next microtask, so a write made in that moment throws.

## Rendering

- A component re-renders for state it declares even if it only reads it in handlers.
- A change anywhere inside a shared object re-renders every component that uses it. `memo` children skip unchanged parts.
- Without React Compiler, a `$derived` in a component is computed on every render.

## Effects

- `$effect.pre` runs after React has changed the DOM.
- Only what is read before the first `await` is tracked.
- `ref.current`, `window` and other changeable values that are not state never re-run an effect.
- The loop limit does not see a loop that goes through a parent's state and comes back as a prop.

## Classes and factories

- A subclass that declares a plain field under the name of a parent's rune field hides it.
- A factory or class that arrives as a prop, through context or from a package is not checked for being called during render, if the component has no other runes. The state is then new on every render (**silent**).
- State that holds other state is kept in memory by it until removed from the holder.

## Server

- See [Server Components](server-components.md#module-state-is-shared-by-every-request) for the writes that are not caught.

## Build tools

- `.mdx` files are not processed.
- Files in `node_modules` are not processed.
- `next dev --webpack` and Vite add no Fast Refresh information to `.ts` files, so adding a hook to a custom hook in one breaks the page until a reload. Plain React hooks behave the same.
- Turbopack drops source maps from loaders for browser code, so production stack traces there show the rewritten code, on the right lines.
- With `"type": "commonjs"` in an app's `package.json`, Turbopack fails to build.
- Rollup, esbuild, webpack and Rspack are only tested by building a small app.
- A component with runes becomes a `const`, so it cannot be used above its declaration, for example across a circular import.
