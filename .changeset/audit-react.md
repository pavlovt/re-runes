---
'@re-runes/react': patch
---

Fixes from an audit of the React package and the compiler (0.7.1 to 0.7.10):

- Rendering: `useSyncExternalStore` gets a snapshot function that is new on each render, so a transition that yields and then reads a new signal cannot commit a torn tree. The render mode survives a sibling that suspends or throws, cleanups that run before the parent's insertion effect, time slicing and server rendering, and no longer leaves hydration switched on after a server render. The staged `useInputs` and pending reads of a render that React throws away are dropped, so it cannot restart a `$derived` or an `$effect`.
- `$derived` aborts its `AbortSignal` on a real unmount (and not on StrictMode's first one), and a `use(promise)` inside it is not cached as an error. A `useFactory` or `useStore` that throws no longer leaves the render mode on. The server version of `$derived` follows local state that is written during the same render.
- `$effect` inputs compare `RegExp` by source and flags, and data that holds itself without a depth limit. `DerivedHandle.set` unwraps a snapshot taken in render.
- A write to state that another component reads no longer gives this one a new handle, which kept React Compiler from skipping work. `useStandIn` no longer calls getters twice, `standIn` keeps `this` on the live object, and `tracked` drops the dependencies of a branch that was not taken.
- Compiler: type wrappers (`fn!()`, `(fn as Fn)()`, `satisfies`, `<T>x`) are looked through at call sites, in local functions and for `$$fresh`, and only on rune bindings. `$$scope` and the runtime names cannot collide with your own; `hoist` keeps generics and the arity of `forwardRef`. A render prop such as `onRender={() => <b>{store.x}</b>}` tracks its keys; `<ui.Button />` with shared `ui` works; a default or an object literal that holds a hook result is fresh. `import type * as`, `export type { derived }`, accessor fields, constructor parameter properties, computed accessor pairs and a `BigInt` `n++` statement compile. A `$derived` field that reads a window value, a `reactivity` import or a barrel to shared state is an error.
- Bundlers: comments in imports no longer confuse the scan for shared state; `@re-runes/react/reactivity/window` re-exported through a barrel and symlinked workspaces are followed; `.cjs` and `.cts` are scanned; Vite 5 (`handleHotUpdate`) and Windows paths work, and the watch tables are pruned. `withReRunes` supports Next.js 15.0 to 15.2 (`experimental.turbo`), config functions and source maps from earlier loaders.
- `useSearchParam().set()` batches consecutive writes and skips ones that change nothing. `createQuery` applies options at once, reads them once on mount, and warns when it is created with no owner; `invalidates` keys are snapshots.
- ESLint: `no-snapshot-mutation` sees an alias of a snapshot, `no-factory-in-render` knows `persisted`, `searchParam`, `entryState` and `createContextStore` (also through a barrel or a namespace), and neither flags Next.js route handlers (`GET`, `POST`).
- In development, a warning names the cause when two copies of `@re-runes/react` are loaded.

Internals: `transform/index.ts` is split into `names`, `types`, `syntax` and `preflight`. The output is the same.
