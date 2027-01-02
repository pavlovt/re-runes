# re-runes — design

Svelte 5 runes for React. Write `let count = $state(0); count++` and get a React component that re-renders.

Status: M0–M11 and the "later" features of the roadmap are built; nothing is published (2026-12-08).

## Goals

- The same way of writing state as Svelte 5: `$state`, `$derived`, `$effect`, with plain reads and plain mutation.
- Works inside components and in shared modules (Svelte's `.svelte.js` use case).
- Easy to add: `npm i re-runes` plus one line of build config. No Babel config.
- Compatible with React Compiler.
- Works in Next.js: Client Components fully, Server Components without crashing.

Non-goals: Svelte-level fine-grained DOM updates (React re-renders per component), `$props`/`$bindable` (React has props and one-way data flow), `$host` (custom elements only).

## What users write

```tsx
// Counter.tsx
import { $state, $derived, $effect } from '@re-runes/react';

export function Counter() {
  let count = $state(0);
  const double = $derived(count * 2);

  $effect(() => {
    document.title = `Count: ${count}`;
  });

  return <button onClick={() => count++}>{count} / {double}</button>;
}
```

```ts
// cart.rune.ts — shared state, no component needed
import { $state } from '@re-runes/react';

export const cart = $state({
  items: [] as Item[],
  get total(): number {
    return this.items.reduce((s, i) => s + i.price, 0);
  },
});
```

```tsx
// CartButton.tsx
import { cart } from './cart.rune';

export function CartButton({ item }: { item: Item }) {
  return <button onClick={() => cart.items.push(item)}>Add {cart.total} ({cart.items.length})</button>;
}
```

Runes are imported from `@re-runes/react`, not globals as in Svelte, which gives TypeScript real types. Shared state lives in `*.rune.ts` / `*.rune.js` files (also `.tsx` / `.jsx`), as Svelte's lives in `.svelte.ts`. Components keep their ordinary names.

## Runes

| Rune | Version | Notes |
|---|---|---|
| `$state(v)` | v1 | Deeply reactive. Objects and arrays become proxies. Primitives are reassigned with `=`, `++` and so on. |
| `$state.raw(v)` | v1 | Not deep: only reassignment triggers updates. For large data you replace instead of mutate. |
| `$state.snapshot(v)` | v1 | Plain, serializable copy. For APIs, Server Actions and `console.log`. |
| `$derived(expr)` / `$derived.by(fn)` | v1 | Dependencies tracked automatically, no deps array. Lazy and cached. |
| `$effect(fn)` | v1 | Runs after commit (via `useEffect`). Re-runs when state it read changes, or a prop or other value it uses. Returning a function gives cleanup. |
| `$effect.pre(fn)` | v1 | Same, before paint (via `useLayoutEffect`). |
| `$effect.root(fn)` | v1 | Effects outside a component (e.g. in a module). Returns a dispose function. |
| `$effect.tracking()` | yes | True while an effect or derived runs; false in a component's render. |
| `$inspect(…)`, `.with(fn)`, `$inspect.trace()` | yes | Dev-only logging, in the browser |
| `$state` in class fields | v1 | Svelte supports `class Todo { done = $state(false) }` |
| `$props`, `$bindable`, `$host` | no | See non-goals |

### Why `$derived` and `$effect` instead of `useMemo` and `useEffect`

- No dependency arrays, so no stale or missing deps and no exhaustive-deps lint rule.
- Effects read current values, so no stale closures.
- Both work in shared modules, where React hooks can't be used.

The docs should repeat Svelte's warning: use `$derived` for values computed from state, not an `$effect` that writes to state.

#### A `v-for` of a server template (Vue 3.5.49)

From 3.5.49 `ssrRenderList` reads `toRaw(array)` and makes each item reactive again, so the guard's `get` never
runs. The Vite plugin points the `ssrRenderList` of a compiled template at `guarded.ts`, which gives Vue a copy
with guarded items. Making the guard answer `isReactive` or `isReadonly` differently was rejected: `watch` and the
array methods of Vue read both. Test: `ssr-guarded.test.ts`, "a list in a template".

## Known limits (same as Svelte)

- State that is assigned to can't be exported (`export let count = $state(0)` followed by `count++` is a compile error): importers would get a copy. Export a `$state` object, or an object with getters.
- A `$derived` can't be exported either: an importer could not tell that it has to read it. Use a getter, as under "Sharing derived values".
- Destructuring copies the value: `let { x } = obj` is not reactive.

## How it works

Two parts: a compile-time transform and a small runtime.

### Transform

It looks at one file and its name. A file is rewritten if it imports, at run time, from `@re-runes/react` or from a `*.rune` path, also through plain files (see "Decisions from M4"); a bare `import '@re-runes/react';` marks a file by hand. A fast text check skips all others. Sketch of the output for `Counter` above:

```tsx
import { withRunes, useRuneScope, useStateRune, useDerivedRune, useEffectRune } from '@re-runes/react/internal';

function Counter$() {
  const $$scope = useRuneScope();
  const count = useStateRune($$scope, 0);
  const double = useDerivedRune($$scope, () => count.get() * 2);

  useEffectRune(() => {
    document.title = `Count: ${count.get()}`;
  }, []);

  return <button onClick={() => count.set(count.get() + 1)}>{count.get()} / {double.get()}</button>;
}
const useCounter$ = Counter$;
export const Counter = withRunes(function Counter(...args) {
  return useCounter$(...args);
});
```

Rules:

- Components are top-level functions with a capitalized name, and hooks top-level `use*` functions, also as arrows or inside `memo`, `forwardRef` and other wrappers. Async functions are left alone.
- A component or hook that uses runes, module state or `useFactory` is hoisted to a top-level `Name$` function and exported through `withRunes` (see "Knowing when rendering has ended"). It must be a separate function: React Compiler silently skips a function written inside the `withRunes(...)` call. What `withRunes` gets is a one-line function that calls it, for Fast Refresh (see "Decisions from M4").
- In a component or hook each rune becomes one hook, called unconditionally. A rune in a condition, loop, nested function or after a `return` is a compile error, matching React's hook rules.
- A component reads anything declared outside it, its imports included, through a hook, `const _cart = useModuleRune($$scope, cart)`, then `_cart.get()`. Left alone: JSX tag names, `new F()`, parameter defaults, the initial value of a `$state`, imports from React, anything named like a hook, and same-file classes and literal constants, and imports that the scan found to be plain data. Same-file functions too, unless the component calls one that reads module state. A call `f()` goes through `useModuleFunction` when `f` comes from shared state or is such a function, except inside a function given to a hook (`useMemo`, `useCallback`), whose deps decide.
- Outside components and hooks runes are allowed only in `*.rune` files. `$state` that is never assigned to becomes a proxy and is read as written; assigned `$state` becomes a signal; `$derived` a computed. Other functions that declare runes (factories) get a dev check that they are not called while rendering.
- Reads of a signal become `.get()`. Assignments and update operators (`=`, `+=`, `??=`, `++`) become `.set()`.
- Object and array state is a proxy, so `cart.items.push(x)` needs no rewriting.
- In components and hooks, an object literal with `get`/`set` becomes `$$accessors(plain, definitions)`, because React Compiler gives up on accessors. `this` in them is a compile error.
- `$effect` and `$effect.pre` in the body of a component or hook become a hook; inside another effect, an `$effect.root` or a factory they become a plain call that belongs to whatever is running (see "Decisions from M5").
- A rune that is a class field becomes a private field with accessors (see "Decisions from M6").
- Components with runes must be at the top level, one per statement.

### Sharing derived values

- A getter inside an exported `$state` object.
- An exported plain object with getters, or an instance made by a factory at module level. A component gets a stand-in with the same properties, replaced when what the getters read changes, so `===` with the original is false inside components.
- `const total = $derived(getTotal())` in the component.

A call works too: `{getTotal()}`, or a method, `{shared.count()}`, also after `useFactory`. React Compiler would cache a call for good, so the component gets the function wrapped: called during render, it runs inside a throwaway computed that records what it read, and the wrapper is replaced when any of that changes. A stand-in object holds such wrappers for its methods and is replaced when one of them is. Each component keeps its own records (on its store), since what one call read says nothing of another's. A method that read nothing keeps its identity.

### Factories

Called in a component body, a factory would create new state on every render. In development it throws, also from `useMemo` or a `useState` initializer, naming `useFactory`: `const counter = useFactory(createCounter)` keeps one instance per component. Chosen over wrapping such calls in a hook automatically, which the transform can't do for imported factories.

### Runtime

- **Signals:** a small push-pull signal graph (signals, computeds, effects), like Svelte's or Preact's. Proxies create one signal per property on demand.
- **Re-rendering:** each rune hook records its source, and the version it saw, in the render's `seen` map. One `useSyncExternalStore` per scope receives a fresh per-render `getSnapshot` over that `seen` map (idempotent via a `checked` map for DEV double-calls) and subscribes on commit (`useLayoutEffect`). A write reaches the component through `setState`, at the priority of its cause (see "Decisions after M71: the priority of an update"). Nothing subscribes or mutates `ScopeStore` (`calls`, `shown`, `handles`) during render (render-prop/hook `activeRender` staging is cleared in `useInsertionEffect` and committed/pruned on layout), so a render that suspends, throws or is discarded leaks no subscriptions or stale call records, and concurrent tearing is caught before commit.
- **Snapshots during render:** while a component renders, reading state returns immutable, structurally shared snapshots (Valtio's pattern). A changed object gets a new reference, an unchanged one keeps its reference. Outside render (event handlers, effects), reads return the live proxy, so mutation works (exceptions under "Known limits"). This is what keeps React Compiler and `React.memo` correct.
- **`$derived` and effects always read live state,** even when first run during a render, because what they keep is used later. A `$derived` in a component keeps two computeds: a frozen one for render and a live one for handlers.

A known difference from Svelte that comes from the snapshot rule: `const items = cart.items` in render, then `items.push(x)` in a handler, mutates a frozen snapshot. The runtime throws a dev error naming the fix (write through `cart.items`).

### Decisions from the M2 prototype

Verified with React 19.3 and `babel-plugin-react-compiler` 1.0.

**What React Compiler forces:**

- It caches `x.get()` on the identity of `x`. So hooks return a handle that is replaced exactly when its value changes.
- It treats module-level bindings as constants: `{cart.items.length}` is computed once and never again. So module state goes through `useModuleRune`.
- Tracking cannot rely on reads happening, since cached blocks skip them. So the hooks themselves record dependencies, and there is no global "active scope" for tracking.

**Knowing when rendering has ended.** To decide whether a read returns a snapshot, the runtime passively inspects React's internal hook dispatcher (`React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE?.H`, read-only and never patched). While React is inside a function component render, `.H` is an active hooks dispatcher (`useState !== useEffect`); outside render — before first render (`null`), between time slices, after a throw/unwind, and during commit (`useInsertionEffect`, `useLayoutEffect`, `useEffect`, and unmounting cleanups) — `.H` is `null` or `ContextOnlyDispatcher` (`useState === useEffect`, also recorded on commit). If that internals slot is ever absent, the runtime falls back to a balanced `renderDepth > 0` stack in `withRunes`, and wraps effect runs and cleanups in `outsideRender` as defense-in-depth.

- `try/finally` around the component body was rejected: React Compiler fails with `Handle TryStatement without a catch clause`, and `try/catch` fails on any ternary, `&&` or `?.`.
- So `withRunes` lives outside the compiled function, keeping component tracking and the fallback stack balanced via `try/finally` without clearing global state on catch or in microtasks (while `activeRender` stays alive through render props and hook-returned functions and clears in `useInsertionEffect`).
- Ending render mode via a manual flag cleared as soon as the component function returns was rejected: a render prop run later by a child would get live objects, and a `memo` grandchild would go stale silently.
- Passive read-only inspection of `.H` avoids patching React's dispatcher (unlike early Preact Signals) and naturally scopes render mode to React's own render execution across siblings, Suspense, time slices, bailouts and `flushSync` unmounts.
- Cost of the wrapper: `function Counter` becomes a `const`, so it can't be used above its declaration, for example across a circular import.

**Known limits:**

- A render prop run by a class component on its own (where React keeps `ContextOnlyDispatcher` on `.H`), or in the fallback path when React internals are absent, gets live state instead of a snapshot. Plain function components that re-render on their own still have an active hooks dispatcher and keep getting snapshots.
- A component re-renders for state it declares but reads only in handlers.
- A write inside `startTransition` or a DOM event, caused by the render of an unfinished transition, starts that transition over if a mounted component reads the state.
- State held inside a built-in `Map`, an instance of a class without runes or a `$state.raw` array is not frozen or tracked.
- `@re-runes/react/reactivity` (`ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL`, `ReactiveURLSearchParams`) subclasses the built-ins. Each carries the same record as an instance of a class with rune fields, so render gets a new view of it after a change and shared ones are covered by the server guard. Values held are not proxied, as in Svelte; during render they are given as snapshots. Made outside a component or hook, one has to be in a `*.rune` file.
- Subscription is per top-level key of a state root, when the transform can list the keys and the runtime can tell the keys apart (see "Decisions from M12"); otherwise per state root. Arrays, accessors, methods, inherited keys, `$derived` fields and reactive built-ins follow the whole root. `memo` children still skip unchanged parts.
- `===` with a snapshot from render is false. `indexOf`, `includes` and `lastIndexOf` of state arrays, and the keys of reactive `Map`s and `Set`s, map a snapshot back to its state.
- A `$derived` in a component is kept between renders by the values it uses that are not state, as an assigned one is ("Decisions from M5"); one that uses a value declared below it, which those values cannot include, is recomputed on every render.
- In development, a write during render to state created outside any component throws. A component's own state may be written, as `setState` during render may.
- In development, `structuredClone` of a value read during render throws; use `$state.snapshot`.

**What others do** (from their docs and issues, not tested here):

- Preact's [`useSignals`](https://github.com/preactjs/signals/blob/main/packages/react/runtime/src/index.ts) uses `try/finally` when transformed, and otherwise closes the scope lazily, as we do. [Its transform with React Compiler](https://github.com/preactjs/signals/issues/652) is reported not to update.
- [MobX `observer`](https://mobx.js.org/react-compiler.html) does not work with React Compiler.
- [Legend-State](https://legendapp.com/open-source/state/v3/react/react-api/) tells compiler users to read state through a hook, which is our approach.
- React before 19.3 can resubscribe a store without reading it ([mobx#4608](https://github.com/mobxjs/mobx/issues/4608)), so the store checks for missed writes when it subscribes.

### Decisions from M3

**Which files are rewritten.** `CartButton.tsx` above imports nothing from `@re-runes/react`, yet without the rewrite it would never update, and the transform sees one file at a time. So shared state lives in `*.rune` files, and an import path ending in `.rune` marks the importer. Rejected: a manual `import '@re-runes/react';` in each importer (forgetting it fails silently), rewriting every component (touches the whole app, and Server Components can't take hooks).

**Limits of the rewrite:**

- A component re-renders for module state through hooks only. A component that is not top-level and reads module state is a compile error. Arrays that hold state and getters at any depth of an exported object are read into the view render gets.
- Writing to a property of a hook's or factory's result in the component (`counter.count++`) makes React Compiler skip that component. It still works; calling a method avoids it.
- In a component, `$state(cart)` shares the object, while `$state(cart.items)` starts from a copy of what render saw.
- Writing to an item taken during render, such as `todo.done = true` inside `todos.map(...)`, throws the snapshot error. This is the difference from Svelte described under "Runtime", in its most common form.
- Functions named `GET`, `HEAD`, `POST`, `PUT`, `DELETE`, `PATCH` or `OPTIONS` are never components: they are Next.js route handlers.

### Decisions from M4

Result of go/no-go #2: **go**. Verified with Next.js 16.5.1 and React Compiler on, in `next dev` and `next build`, with webpack and with Turbopack (`examples/next`).

**Shared state behind other files.** The loader follows static imports and re-exports through plain `.ts`/`.js`/`.mjs`/`.mts` files, stopping at `.tsx`, `.jsx` and `node_modules`, and makes each file it reads a dependency, so a barrel that starts to pass on state rebuilds its importers. A `.tsx` or `.jsx` file that re-exports from a rune file is a compile error.

**Fast Refresh.** It signs a function for the hooks the function calls, and `withRunes(Counter$)` calls none. So adding a `$state` while `next dev` ran kept the old hooks and crashed with "Rendered more hooks than during the previous render". The exported function now calls `Counter$` under a hook's name, `useCounter$`, which makes its signature include that of `Counter$`. A custom hook's wrapper is first held in a capitalized name (`UseCounter$`), because Next.js signs what `withRunes` returns only then.

**Server Components.** `@re-runes/react/internal` has a hook-free `react-server` build, brought forward from M7.

**Setup.** `withReRunes` takes a config object or a config function (sync or async, M35), and adds to the `turbopack.rules` and `webpack` that the config already has. For Next.js 15.0 to 15.2, which read Turbopack's rules from `experimental.turbo` and have no conditions, it writes there (chosen by the installed version) and the loader leaves files in `node_modules` alone. Its webpack rule is added after the config's own `webpack` function, so that it runs first of the `pre` loaders.

**Known limits:**

- State reached only through a `.tsx` or `.jsx` file, a package in `node_modules`, `import()` or `require()` is not seen: the component shows the first value and **never updates**. Nothing detects this.
- `next dev --webpack` gives `.ts` files no Fast Refresh signatures, so adding a hook to a custom hook in one breaks the page until a reload. Plain React hooks behave the same; naming the file `.tsx`, or Turbopack, avoids it.
- Turbopack 16.5.1 drops a loader's source map for browser code, so production stack traces show the rewritten code. Line numbers stay right because the loader keeps each line in place ([upstream fix](https://github.com/vercel/next.js/pull/101159)).
- With `"type": "commonjs"` in the app's `package.json`, Turbopack fails to build with a message about the module format.
- `.mdx` files are not rewritten, so a rune there throws.

### Decisions from M5

**Who re-runs an effect.** The signal graph notices that state an effect read has changed; React runs it, after the next commit of its component, so it sees the screen as it now is. A re-run therefore costs one render of the component. What is not state (props, hook results, values computed from them) cannot be noticed that way, so the transform collects the ones the effect uses and passes them to `useEffectRune` as deps: `[title, user?.name]`. Nobody writes them. A `$derived` or a local function stands for what it uses. State is not among them, so an effect depends only on the state its last run read. What the component builds while rendering (a literal, a copy, a rest element, a default) can be a new object every time, so the transform marks it and the runtime compares what is in it; props and hook results are compared as React compares them. The same holds for the deps of an assigned `$derived`. A class instance, and what a factory made, reaches render through a view that is replaced after each change inside it, so an effect compares what the view stands for (M62). A `$derived` still compares the view, since its value may hold it, and is then a new computed; the transform passes what an effect uses through a `$derived` a second time, to be compared in the same way, or the effect would go on following the old one.

**When an assigned `$derived` is reset (M62).** When something that its expression read changes, as in Svelte, and not when a view or a snapshot from render is replaced by a new one of the same state: that lost what a visitor had typed. A `$derived` that is not assigned is made again for each new view, since what it gives can hold the old one (a closure, a `Map`); an assigned value holds nothing of the expression, so the old computed is kept as long as the expression would read the same. That is asked of the graph, not of the result: comparing results would keep a draft of one item for another with the same name. Reads of an instance are followed by the computed itself. A snapshot of a `$state` object is plain data, so nothing follows a read of it; the transform therefore makes the variables of the expression its parameters, and at the first assignment the runtime runs it once more with the state itself in their place, to learn what it reads there. The value always comes from the snapshots, which may be old ones that the app kept. For `a.b.c` the transform also passes `a` and `a.b`, so that another object is told from the same one changed. Two things stay out: a variable used only through a local function or another `$derived` cannot be a parameter, so a snapshot there is compared as a whole; and a plain object has no identity to go by, so it is compared by what was read of it, or as a whole. Vue follows by key and needed nothing. Angular has one signal for a whole object, so there the source of the `linkedSignal` is a computed that asks core, which knows the keys, whether what was read has changed.

**A re-run uses the code of the latest render.** Fast Refresh keeps effects started, and in the Next.js version tested does not run them again on an edit, with or without runes. Without this, the next state change would run the code from before the edit.

**Where effects may be.** In a component or hook: a statement at the top level, as for other hooks. Inside an effect or `$effect.root`: anywhere, and it stops with its parent. In a factory (a `*.rune` file): it needs an owner, which `useFactory` or `$effect.root` provides, and calling the factory without one throws. At module level: only inside `$effect.root`. An effect whose deps are declared below it is a compile error.

**Loops.** An effect that writes state it reads settles if the writes do. After 25 runs that set each other off, it throws and says so.

**On the server** effects in components do not run. `$effect.root` runs wherever its code is evaluated, server rendering included, so a module that touches the browser has to check for it; in the `react-server` build it does nothing.

**`untrack`** is exported from `@re-runes/react`, as from `svelte`.

**Known limits:**

- `$effect.pre` runs after React has changed the DOM, before the browser paints. Svelte's runs before the DOM changes, so it cannot be used here to measure what is about to be replaced.
- Only what an effect reads before its first `await` is tracked, as in Svelte.
- `ref.current`, `window` and other mutable data that is not state is neither tracked nor a dep: a change to it never re-runs the effect.
- A function prop that is new on every render re-runs the effect on every render.
- The loop limit does not see a loop that goes through a parent's state and comes back as a prop.
- Editing a `*.rune` file that has `$effect.root` leaves the old root running until the page is reloaded. Effects made by a factory keep the code they were created with.

### Decisions from M6

**The classes.** `$state`, `$state.raw`, `$derived` and `$derived.by` can be class fields, also assigned by a top-level statement of the constructor (`this.text = $state(text)`). As in Svelte, a public field becomes a private one with a `get` and `set` on the prototype, so the class works the same from outside. Such a class is declared at the top level of a `*.rune` file.

**What a component sees.** Not a frozen copy: that would lose `#private` members, and methods would fail on it. It gets a view that reads and writes the instance itself, and whose identity changes when a field, or anything inside one, changes. That is what React Compiler and `memo` compare, so only what shows a changed instance renders again. Unlike with plain objects, `todo.done = true` and `todo.toggle()` work on an item taken during render. (Written inside the component itself, the former makes React Compiler skip that component; a method does not.)

**Creating instances.** `new Todo()` in a component body throws in development, as a factory call does: use `useFactory(() => new Todo())`. In a component or hook, a `$state` or `$state.raw` initial value that calls a function or constructor is now computed once, not on every render, so `$state([new Todo()])` and `$state(createCounter())` work. Values that call a hook are computed on every render, as before.

**`$state.snapshot`** of an instance is what its `toJSON` returns, and without one a plain object of its public rune fields and own properties. Svelte's keeps only what `structuredClone` would, which drops rune fields.

**A `$derived` field cannot read state outside its instance:** a component holding the instance would not hear of changes to it. Reading a module rune or an import from a `*.rune` file there is a compile error. Capitalized imports are taken to be classes and left alone.

**Errors.** Compile errors: runes as static, computed-name, decorated or `accessor` fields, `$state` or `$derived` variables anywhere inside a class.

**TypeScript** rejects `label = $derived(this.text)` when only the constructor assigns `text` (error 2729), because the rune looks like an ordinary call. Write `$derived.by(() => this.text)`.

**Known limits:**

- These do not update the component, without an error:
  - a getter, or a `$derived` field going through a function, that reads state outside its instance;
  - an instance that reaches a component through `useState`, `useRef`, `useMemo` or a parent without runes;
  - plain fields of an instance.
- A subclass that declares a plain field under the name of a parent's rune field hides it.
- `JSON.stringify` of an instance leaves out rune fields: use `$state.snapshot` or give the class a `toJSON`.
- What render sees is not the instance itself: `list.indexOf(todo)` and `todo !== other` with a value from render can be wrong, as with snapshots.
- Creating state while rendering is refused when the factory or class is imported from shared state (also through a barrel) or declared in the same file. One that reaches a component another way, such as a prop, a context or a package, is not recognized if the component has no other runes: the state is then new on every render.
- After a Fast Refresh edit, existing instances keep their old methods.

### Decisions from M7

**The leak guard** refuses a write to module state while a component renders on the server. It **throws in production too**, where the plan was to warn: a warning would still let one request's data reach another's page.

- Module state is state created outside a render. State a component or its factory creates while rendering belongs to that render and can be changed there.
- Two things say that a render is going on. In Server Components, React's `cache()` returns the same object twice only while it renders a request. In Client Components rendered on the server, `withRunes` counts the calls.
- Not refused: module initialisation, Server Actions, route handlers and, though not tested, middleware and `after()`. Nothing is refused in the browser, and plain objects, `Map`s and variables are not state.
- On the server, module state does not remember per-request state that holds it, which would keep that state alive after the request.

**`@re-runes/react` has a `react-server` build** too, in which `useFactory` calls the factory. There `$derived` is computed once, when first read.

**Hydration.** Module state must be the same on the server and in the browser when the page is hydrated. Read `localStorage` and the like in `$effect`, not where the module is initialised.

**Next.js keeps several copies of a module on the server.** What a Server Action or route handler changes never shows in the server-rendered HTML of Client Components. With webpack, an action that a Client Component imports has its own copy even next to Server Components: pass the action down from a Server Component instead (`examples/next/app/actions`). Route handlers may have a copy of their own too.

**Server Actions** take `$state.snapshot(x)`. A live class instance is not refused when sent: Next.js sends a reference that the server cannot read.

**Known limits:**

- On the server these writes are **not** refused:
  - by a Client Component that the transform did not rewrite, such as one from a package;
  - by a render prop that another component calls;
  - to state of a module first loaded while a component renders.
- State that holds other state is retained by it until removed from the holder, in the browser too: `$state({ item })` in a component keeps that component's object alive as long as `item`.

### Decisions from M8

**One plugin** (`packages/react/src/unplugin.ts`) serves Vite, Rollup, esbuild, webpack and Rspack, as `@re-runes/react/vite` and so on, each the default export. Next.js keeps its own setup, because Turbopack takes loaders only. Both follow imports to rune files with the same code (`packages/react/src/follow.ts`), through each bundler's own resolver.

**Vite** keeps what it has for a file when a barrel it imports changes, so the plugin invalidates the files whose rewrite depended on that barrel. It also has Vite prepare `@re-runes/react/internal` up front, which only rewritten code imports.

**React Compiler** with Vite runs through `@rolldown/plugin-babel`; `reRunes()` comes first in `plugins`.

**Known limits:**

- Vite's React plugin adds no Fast Refresh code to `.ts` files, so adding a hook to a custom hook in one breaks the page until a reload, with or without runes.
- Barrels update while the dev server runs on Vite 5 (`handleHotUpdate`) and on Vite 6 or later (`hotUpdate`). Only Vite 8 is tested.
- Rollup, esbuild, webpack and Rspack are tested by building a tiny app, not in a browser or in watch mode.
- The plugins need Node.js 20.19 or later, which `unplugin` requires.

### Decisions from M12

**The transform picks the keys.** Tracking reads at run time does not work, because React Compiler skips cached reads. So for each module binding a component reads, the transform lists the keys it reads while rendering and passes them to `useModuleRune` as a third argument. A key is `x.key`, `x?.key`, `x['key']`, `x[0]`, or a name in `const { key } = x`. Any other use (passed on, spread, a rest destructuring, `for…in`, a computed key that is not known in time, returned from a hook) means no list, so the component follows all of it. Reads inside a function given as an `on…` prop do not count, since an event handler does not run while rendering; reads in effects and in callbacks such as `.map`'s do. A component that reads the binding only in handlers does not read it in the render at all (see D-20 in "Decisions after M71").

**The runtime decides whether the keys can be told apart** (`keySources`). For a proxy: each key's own signal, which a write to that key bumps, and the version of the proxy it holds, made a proxy at once so that a change inside it is heard. For a class instance: each `$state` field's signal and the version of its value. It gives up, and the component follows the whole version as before, for an array, an accessor or a method (either may read any key), an inherited key, a `$derived` field (whose sources are not known), and reactive built-ins (whose members are methods), other than `get`, `has` and `size` of a map or a set (U-5). A key that does not exist yet gets a signal, which defining it bumps.

**What render gets does not change**: the frozen snapshot of the whole object, whose identity changes with any change. Only the subscription narrows. A component that renders for another reason gets the new snapshot, so React Compiler and `memo` stay correct.

**Not narrowed:** what `useFactory` and context stores return, since the transform does not see how a hook's result is used; and plain objects with getters, which go through a stand-in.

**Measured before building it** (the M12 spike in ROADMAP.md): in the examples and tests, every component that reads an exported object got a key list; but there every exported object had one key, so the gain is for stores with several keys and classes with several fields.

### Decisions from M13

**Listening only while listened to.** A source has `watched` and `unwatched` hooks, called when it gets its first subscriber and loses its last. `WatchedSignal` runs `start` and its cleanup there, and bumps its version when stopped, so that whoever reads next reads again (as Svelte does). Effects, subscribed computeds and component stores all subscribe through the same `subscribe`, so the browser is listened to exactly while something is mounted or running that reads the value. An effect that runs again keeps the sources it still reads, so it does not stop and start them.

**`createSubscriber`** is a `WatchedSignal` and a function that reads it. A component follows it through what it already follows: a getter, a function call recorded during render, a `$derived` or an `$effect`.

**`MediaQuery` and the window values** are instances whose version, the one that render views and the server guard use, is a `WatchedSignal`: `reactiveInstance(instance, start)`. So they are state in the same way as the reactive built-ins, also inside `$state` and class fields. `current` reads the browser live each time; the subscription only says when to look again.

**The window values** come from their own entry, `@re-runes/react/reactivity/window`, as in Svelte. The transform treats an import from it as shared state, like an import from a rune file, so a component that only reads `innerWidth` is rewritten.

**Hydration.** React asks `useSyncExternalStore` for the server snapshot on the server and while hydrating, and nowhere else. On the server (`SERVER` / no `document`), `setHydrating(true)` is never called. In the browser, `getServerSnapshot` sets `hydrating` only for client hydration (not for `react-dom/server`'s server dispatcher), and clears it on commit (`useInsertionEffect`) or a non-hydrating `getSnapshot`. Core's `isHydrating()` is gated via `setHydratingCheck` on an active render (treating a server render dispatcher in jsdom as hydrating only while that render runs), so `renderToString` and `renderToReadableStream` never leave `isHydrating()` true on return, while hydrating siblings and fallbacks keep seeing `isHydrating() === true` even if a child suspends or throws. While hydrating, and on the server, `current` gives the fallback (`false` or the one given to `MediaQuery`, `undefined` for the window values) and remembers that it did. When listening starts after hydration, it bumps the version once, so the component renders again with the real value. Without server rendering the real value is there from the first render.

**Known limits:**

- A `$derived` that reads a browser value, read in a handler while nothing listens to that value, keeps the result it had: nothing tells it that the browser changed.

### Decisions from M14

**`persisted` is a class instance, like `MediaQuery`.** `Persisted<T>` is made with `reactiveInstance(this, start, onChange)`, so it is state in the same ways as the reactive built-ins: inside `$state` and class fields, and covered by the server guard. `current` is a deep proxy, so `prefs.current.theme = 'dark'` works. The new `onChange` hook of a `Meta` runs on every change below the object, and schedules one write in a microtask, so several changes make one `setItem`.

**Storage events.** Listening to `storage` starts with the first reader (`WatchedSignal`), reads storage once at that time (another tab may have written meanwhile), and stops with the last. A key of `null` is `clear()`. The text last read or written is remembered, so a change that came from another tab is not written back. Instances with the same storage and key in one document are kept in a group per key (weak references), and one that writes tells the others to read storage, as from a `storage` event; a load caused that way cancels the reader's own pending write, so instances with different `serialize` do not answer each other for ever. It is read with `window.localStorage`, since Node 26 defines a `localStorage` global of its own that hides jsdom's in tests.

**Hydration** is as for `MediaQuery`: `initial` on the server and while hydrating, the stored value after. The page says that the first paint shows `initial`. The value is also read in the constructor, in the browser, so without server rendering it is right from the first render.

**Bad data.** Unreadable text, a version without `migrate`, a failing `serialize`, a full or blocked storage: a `console.warn` naming the key, and `initial` (or the unchanged value). Text that could not be read is kept in storage until the value really changes, so that a newer version of the app does not lose data a user still has.

**Versions.** With `version`, the stored form is `{ version, value }`. Data without that shape counts as version 0.

### Decisions from M15

**One controller per running observer.** `getAbortSignal()` reads the running effect or computed (`activeObserver`) and hands out the signal of a controller kept in a `WeakMap` under it. The controller is aborted, and forgotten so that the next run makes a new one, when the effect or computed is about to run again, and when an effect is disposed. In an effect the abort comes before its cleanup. A run that is skipped because nothing it read changed aborts nothing.

**Anywhere else it throws**, also in a cleanup (those run untracked) and after an `await` (the observer is gone), with a message that says where it can be called.

**Components.** An effect is the same graph effect, so StrictMode's stop and start aborts the first run's signal. A component's `$derived` is a new computed whenever its non-state inputs change, and the old one is dropped; `useAbortDerived` keeps a pending-abort map so that when replaced it aborts the old derived synchronously in an effect after commit (so a render React discards cancels nothing), and on cleanup schedules a microtask to abort on real unmount. StrictMode's simulated remount runs the effect again synchronously and cancels that microtask without aborting, so the derived survives StrictMode mount and still aborts on real unmount. Note also that `Computed.recompute` rethrows React's `SuspenseException` (and thrown thenables) without caching a failure or bumping its version, so `use(promise)` inside `$derived` suspends and recovers cleanly.

### Decisions from M16

**Design question: a factory or a rune the transform knows?** A class, like `MediaQuery` and `persisted`: `searchParam(name, options)` makes an instance that works at module level and in `$state(...)` of a component, with no change to the transform. A new rune, or a hook the transform treats as state, would need rules for where it may be called and would not help React Compiler, which already accepts instances held in `$state`.

**Two versions, because the URL has two owners.** On a page without a router (`@re-runes/react/reactivity`) `SearchParam` extends `ReactiveValue`: it reads `location.search`, listens to `popstate` and to its own event while something listens, and writes with `history.replaceState` or `pushState`. All instances of the page stay in step through that event. On the server and while hydrating it is `default`.

In the Next.js App Router the router owns the URL, and a Server Component gets it as a prop; an instance outside React cannot see either, so state read there would differ between the server render and the first client render. So the Next.js version is a hook, `useSearchParam` from `@re-runes/react/next/navigation`, that wraps `useSearchParams`, `usePathname` and `useRouter`: server rendering and the browser read the same value, and a change goes through `router.replace` or `push` with `scroll: false`. It is not state of re-runes (React re-renders it through Next.js), so it needs nothing from the transform.

**Its own entry.** `@re-runes/react/next` imports `node:url` for the loader path, which a Client Component cannot bundle. `next` is an optional peer dependency; the package builds against a small ambient declaration of the three hooks (`packages/react/src/next-modules.d.ts`).

**`set(value)`, not `current = value`, in the hook.** React Compiler rejects assignments to what a hook returns ("This value cannot be modified"), and the milestone's component tests ran with it. The hook returns `{ current, set }`.

**URLs stay clean.** A value equal to `default` is removed from the URL, comparing the serialized text. A `parse` that throws gives `default`. Parameters other than its own, and the hash, are kept. The same value again changes no history entry.

### Decisions from M17

**Spike (go).** Measured in Chromium against the Next.js example, with `next build && next start` on Turbopack: Next.js replaces the whole of `history.state` in `router.replace`, so a key of ours there is lost; `navigation.currentEntry.getState()` is also cleared by it. But `navigation.currentEntry.key` stays the same through `router.replace`, a client navigation and Back, and through a reload; a `push` gets a new key and Back returns the old one. So the entry key identifies the entry, and the data goes in `sessionStorage` under it. Only Chromium was measured. Where there is no Navigation API there is no key, and the state is plain.

**`entryState(name, initial)`, not an option of `$state`.** An instance of `Persisted` whose storage key is a function: `re-runes:entry:<entry key>:<name>` in `sessionStorage`, or none when there is no key. Reading and writing, versions of the value, bad data and hydration are those of `persisted` (M14). Not a `snapshot({ capture, restore })` helper as in SvelteKit: SvelteKit calls it when the framework leaves and returns to a page, and React has no such moment; storing at each change needs no one to call it.

**Following the entry.** One listener on `currententrychange`, for all instances, held through `WeakRef` so that it does not keep a component's instance alive. It reloads each instance in a microtask, not at once: Next.js pushes the entry while it commits, in `useInsertionEffect`, where React rejects updates (the dev warning "useInsertionEffect must not schedule updates"). A change that waits for its microtask write when the entry changes is written first, under the key it was made for; an instance always writes under the key it was last read for.

**A new instance during a Next.js navigation** is made before the entry is pushed, so for a moment it reads the key of the page that is leaving; the reload that follows replaces that. Playwright shows no wrong value after the navigation, in all four modes.

**Same URL.** A link to the current URL replaces the entry in the browser, so the key stays and so does the value.

### Decisions from M18

**Redux DevTools, through its connection API.** `devtools(state, { name })` calls `window.__REDUX_DEVTOOLS_EXTENSION__.connect({ name })`, `init`s with a snapshot, and `send`s one after each change. `subscribe` brings what the extension does: for `JUMP_TO_STATE` and `JUMP_TO_ACTION` the message carries the state as JSON text, which is applied; `ROLLBACK` applies it and `init`s again; `RESET` applies the first snapshot; `COMMIT` `init`s with the current one. The rest (import, replay, dispatching custom actions) is ignored: an entry here describes a change and cannot be run again.

**Following changes.** An effect reads the deep version of the state (`proxyVersion`, which proxies and instances have), so it runs after every change below it, and queues one `send` in a microtask: changes made together in a tick are one entry. Its name comes from comparing the top-level keys of the previous and the new snapshot as JSON, for objects; arrays are just `update`.

**Applying a jump.** In place, in one `batch`: keys that are gone are deleted, the others assigned (through the setters, for a class), arrays spliced. A flag keeps the effect from sending it back, and the comparison base is set to what the state became, so the next change is named against it. Everything that reads the state hears of the jump once.

**Dev only, and no more.** It returns a no-op in production, on the server and without the extension, so it can stay in code. A value that is not state is an error, and it is checked before the extension, so it also shows in a browser that has none.

**Verification.** The unit tests use a stub of the part of the extension's API that is listed here, written from the extension's documentation. The real extension has not been tried: that needs it installed in a browser.

### Decisions from M22 (Vue)

A spike, in `spikes/vue` (removed from the tree after M23; see commit 10215e4 and earlier); `@re-runes/vue` follows it (M23). Verified with Vue 3.5.47 and Vite 8.4.2.

**Vue's own reactivity** is used for the runes: Vue runs `setup` once and already has `ref`, `reactive`, `computed` and `watchEffect`, so none of the React runtime (snapshots, hook rules, render mode) is needed. `@re-runes/core`'s graph is not used for `$state`, `$derived` and `$effect` in Vue.

| Written | Becomes |
|---|---|
| `let x = $state(v)` in `<script setup>` | `const x = ref(v)`, reads and writes get `.value` |
| `const x = $state({…})` in `<script setup>` | `const x = reactive({…})`, read as written |
| `$state` in a `*.rune.ts` file | `reactive` if never assigned in the file and an object; otherwise `ref`, as in React |
| `$state.raw(v)` | `shallowRef(v)` |
| `$derived(e)`, `$derived.by(fn)` | `computed(() => e)`, `computed(fn)` |
| `$effect(fn)`, `$effect.pre(fn)` | `watchEffect` with `flush: 'post'`, `'pre'`; the function's return value is the cleanup |
| `$effect.root(fn)` | an `effectScope`, returning its stop |
| `$state.snapshot(v)` | a plain copy of `toRaw(v)` |
| class field `done = $state(false)` | a private `ref` with a getter and setter; the constructor calls `markRaw(this)` |

- **A `let` of `<script setup>` is always a `ref`.** A template can assign (`v-model`, `@click="n++"`), and the script cannot see it. The handle is declared `const`, which Vue needs for `v-model`.
- **A class instance with rune fields is `markRaw`.** `reactive` would wrap it in a proxy, through which a private field cannot be reached. As in Svelte, instances are not proxied; the fields carry the reactivity.
- **`untrack` is `pauseTracking` and `resetTracking`** of `@vue/reactivity`. There is no `batch`: Vue's scheduler batches.
- **What core's graph builds reaches Vue through a bridge.** `ReactiveDate`, `ReactiveURL`, `ReactiveURLSearchParams`, `persisted`, `searchParam`, `MediaQuery`, `createSubscriber` and the window values keep working on core's graph; a read that Vue makes also reads a `shallowRef` that a core effect bumps when the value changes. Vue has no hook for "nobody reads it any more", and a read during render has no scope or instance to tie a release to. So the core effect lives as long as the scope that was current when the object was made (`setup`), and for ever for an object made at module level. `ReactiveMap` and `ReactiveSet` are Vue's own `reactive(new Map())` and `reactive(new Set())`.
- **No request guard.** `reactive` has no write hook, so writing module state while a server renders cannot be refused as it is in React. The docs say so; a per-request store is the remedy.
- **No shared transform.** About 40% of what a Vue emitter needs is shared with `transform/index.ts`. Each framework has its own transform until a second user of the class-field analysis (Angular, M24) makes splitting it worth it.

### Decisions from M23 (`@re-runes/vue`)

- **Hydration of bridged values.** Core's `ReactiveValue` gives its fallback while `isHydrating()`, and starts listening when first watched. In React the watch happens after render, in Vue the bridge's effect runs inside the read, before the fallback is noted, so the real value was never asked for. The bridge keeps the bridges that were read while hydrating, and the `hydration` plugin (`app.use`) clears the flag after the mount's first microtask and then bumps each one, so that Vue renders again with the real value.
- **The plugin's type is its own.** `@re-runes/vue/vite` types its compiler plugin with a structural type of its own, not Vite's `Plugin` (and since 0.15.0 returns only `{ name: string }[]`): with two copies of Vite's types in one repository the two copies were not comparable. The same shape as Vite's hooks that it uses (`name`, `enforce`, `config`, `transform`).
- **`.vue` files** are parsed by `vue/compiler-sfc`; only the script block is parsed by Babel and edited, with offsets in the whole file, so that errors have the file's line and column and a code frame. A `let` of `<script setup>` is a ref; a `let` in another file is a ref only when assigned.
- **`@vue/reactivity` is a peer dependency** (for `pauseTracking`), next to `vue`.
- **`vue-tsc`** treats a `let` with a literal as a constant of that literal in templates, as it does without runes: `$state<boolean>(true)`.

### Decisions from M24 (Angular)

A spike, in `spikes/angular` (removed from the tree after M25; see commit 10215e4 and earlier); `@re-runes/angular` follows it (M25). Verified with Angular 22.3.1.

- **The way in is a wrapper builder, not a plugin.** Angular's application builder runs user esbuild plugins after its own compiler plugin, which reads `.ts` through TypeScript's program. The wrapper (around `buildApplication` and `executeDevServerBuilder`) patches `ts.sys.readFile` of the app's `typescript` and sets `NG_BUILD_PARALLEL_TS=0`, so that the compilation runs in the patched thread. Watch, HMR, SSR bundles and prerendering all read through it.
- **Mistakes are reported by the wrapper.** An error thrown inside `readFile` makes TypeScript treat the file as missing, so a `RuneError` is kept, the file is read as written, and the build fails with the message.
- **One transform for Vue and Angular.** Both want a handle with `.value`, class fields as private handles with accessors, and the same errors. What differs is names and the runtime. The handle is Vue's `ref` and Angular's `signal`.
- **A declared field type goes to the accessors** (and to the helper as a type argument), because Angular type-checks the transformed text.
- **Native signals for primitives, core's proxy for objects.** `proxyVersion` of the proxy, read by one `graphEffect` per root, bumps an Angular signal that every read through the wrapper reads. Coarse, and enough: a change re-runs the template functions that read the tree.
- **Effects.** `$effect` is `afterRenderEffect` (not on the server), `$effect.pre` is `effect`, `$effect.root` is `createWatch` (`@angular/core/primitives/signals`, semi-public) so that module-level roots need no injector.
- **The request guard is possible**, with `AsyncLocalStorage.enterWith` in an environment initializer for the request and core's `created` and `checkWrite` in the handle. A `providedIn: 'root'` service with rune fields is the store per request.

### Decisions from M25 (`@re-runes/angular`, `@re-runes/transform`)

- **One published compiler.** `@re-runes/transform` is public, like every package: Vue and Angular depend on it and pass a `Target` (names and the runtime module). A private package that both bundled was the spike's proposal; a public one costs one more name to publish, and nobody has to read bundled copies.
- **The builders load `@angular/build` from the workspace root**, so that they share the app's `typescript` (and `@angular/core`); the `readFile` patch must be made on the copy that Angular's compiler uses.
- **What core's graph builds reaches Angular through a bridge**, as in Vue (M22). `ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL`, `ReactiveURLSearchParams`, `persisted`, `searchParam`, `MediaQuery`, `createSubscriber` and the window values keep working on core's graph. Each is wrapped in a proxy: a read through it also reads an Angular `signal`, one per object, that a core `graphEffect` bumps when a representative of the object changes (`getTime()`, `href`, a snapshot of `current` or of the entries); the members that write are passed on as they are. Unlike Vue, `ReactiveMap` and `ReactiveSet` are core's and bridged too, since Angular has no reactive `Map`. The core effect starts at the first read and stops with the `DestroyRef` of the injection context that made the object (a component, a service); for an object made at module level, the window values among them, it lives for ever.
- **Hydration of bridged values**, as in Vue (M23): the bridge keeps the bridges that were read while `isHydrating()`. `provideRunes()` sets the flag when the document was rendered on the server, and when the app is first stable clears it and bumps each one, so that Angular renders again with the real value.
- **The bridge does nothing on the server.** Both bridges return the plain read when core is on the server, so no browser listener is started during a server render.
- **The guard is part of the Angular package, not of core**: `provideRunesServer()` sets core's `setServerRenderCheck` and enters `AsyncLocalStorage` in an environment initializer; `provideRunes()` carries the hydration flag from the server context to the first stable state.
- **`$effect` is `afterRenderEffect`**, so it needs an injection context (constructor or field initializer) and does not run on the server.

### Decisions from M26 (docs)

- **Flat `docs/`, framework prefix for new pages.** Moving the React pages into a folder would have broken their links on npm and on GitHub; a prefix keeps them and still groups the pages by the index.
- **Each package's README is its own file**, with absolute links, because npm resolves relative ones against the package's folder. The root README is for GitHub and the website's landing page, which takes its samples from it by `file=` name.
- **Docs samples are checked by the package they are about**: React's test type-checks and compiles its samples; Vue's and Angular's compile theirs with their own transform. A sample is for the package that its import names.

### Decisions from M37 (the two transforms, and splitting big files)

- **`packages/react/src/transform` and `packages/transform` stay separate.** About 45 lines are identical (`defaultFunction`, the type-wrapper helpers, `isTypeExport`); the rest has diverged on purpose: one rewrites a Babel tree and generates code, the other edits text with MagicString and keeps class field types, and their `RuneError`s locate a node versus an offset in a Vue block. Sharing the 45 lines needs a new dependency of React on `@re-runes/transform` (with magic-string), a new public export, or a new package, which M25 decided against. The duplicates are small and tested on both sides.
- **`transform/index.ts` is split around `class Transform`, not through it.** The names, the collected shapes, the syntax helpers and the preflight checks are their own files (`names.ts`, `types.ts`, `syntax.ts`, `preflight.ts`). The class itself is about 1,900 lines of methods that all read the same fields; splitting it would need public fields or a context passed through about 50 methods, which is not a move of code.
- **`proxy.ts` gives up what has no cycle with it**: the render mode (`render-mode.ts`), `Meta` and its helpers (`meta.ts`) and `$state.snapshot` (`snapshot.ts`). The instance section and the five `Reflect.ownKeys` loops stay: they need the proxy's internals, which a new file could only reach by making them public, and each loop copies differently.

### Decisions from M62 (`resource` after an app was built with it)

- **`update` keeps the age.** What is known is a part of the answer, so it says nothing about the rest. Making it fresh would put off the request that corrects it, and dropping the request that runs would lose a newer whole for an older one with a patch. `set` stays the call for a whole answer.
- **`for` takes the source value, not a key.** The key is an inner matter (JSON with its own marks), and the source value can be typed. That is the third type parameter of `Resource`; it is last and has the default `unknown`, so that annotations with one or two compile, and take any `for`. For a resource with only a fetcher it is `never`.
- **A group is an object with weak members, and there is no list of groups.** Names in a registry would be shared by every request of a server, and a misspelt name would do nothing. For the same reason a resource made on the server does not join. A member stays only as long as something else holds it.
- **`invalidate` asks in a microtask**, as `clear` does since the visitor's page can be left in the same handler; it also joins several calls, and lets a `set` after it stand.

### Decisions from M63 (what an audit of three stores asked for)

- **`begin()` gives an object with its own `set`; `set` itself does not change, and neither it nor `update()` counts as a write in the order** (D-61: if `update()` did, a write that shows its own change with `update()` would refuse its own answer). A number passed to `set` could be left out or mixed up, and an order for every `set` would have to guess when its request began.
- **Only a write that has written refuses an older one.** "Only the newest may write", as the stores had it, asks again after a click that failed, and hides the first answer until the second is there. A failed write therefore needs no call to say so.
- **One count for all resources and groups of a copy**, so that a write of a group and one of a resource can be compared. A group from another copy of the package is refused by the `groups` option already, and a write of one refuses a resource of another copy, so two counts never meet.
- **The order is kept by source value, and at most `max` of them.** For one that was forgotten, the highest forgotten number stands: an old write is then refused, though it may have been right, and never the other way round.
- **`for` is required by the types where there is a source.** Falling back to the source value of now is the fault that `for` was made for, and falling back to that of `begin()` would make a group's write, which knows no resource yet, differ from a resource's. The types can be loosened later, not tightened.
- **On a server `clear()` of a group refuses nothing**: the group is shared by every request there.
- **`tabs` is a name, not `true`.** The channel is shared by the whole origin, and names of groups such as `visitor` are the same in many apps. The group's own name is for a debugger and says nothing about identity.
- **The channel is closed on `pagehide` and opened on `pageshow`.** A browser may keep a page with an open `BroadcastChannel` out of the back/forward cache. A restored page has then missed what was sent, so `tabs` clears on restore as well.
- **The listeners hold the group weakly, and members hold such a group.** A group made inline in `groups` still hears, and one of a module that was replaced in development goes.
- **`when` keeps the source value; it does not make it idle.** The stores made a source up that gave `{}` or `undefined`, and had to name `{}` in every write. With `when` the key stays, so a write needs no name for it, and the kept answer is there on the next visit in the same step.
- **`refetch()` does not ask while `when` gives `false`**, unlike with `enabled` of TanStack Query. An idle source does not let it either, and one rule is easier to remember. The word is `when` and not `on`, which reads as the name of an event.
- **Turning `true` is a start, not a change of source**: `staleTime` decides, and what hydration gave is used up then.
- **A rune file for every framework imports from `@re-runes/core/runes`, and each compiler reads that as its own package.** The specifier is replaced in the source before anything else looks at it, so the transforms, the check of rune files and the request guard know one name only. An alias in the bundler was left out: Angular's builder has no place for one, and TypeScript would not see it. It is in core because core is the one package that all three depend on; the entry holds types, and functions that throw. It is not `@re-runes/core/reactivity`, which has the same types: in a file that no plugin has seen, that would be core's own `resource`, which Vue and Angular do not follow, with no error.
- **Only what names a module counts, not text**: a page that shows code has the name in a template literal, and must keep it. So the parser that the transform has finds the places, and a file that has the name is parsed once more; no other file is.
- **`<package>/re-runes` is read as `<package>/re-runes/<framework>`** (added after M70, for torioki's `bind`). A shared rune file that uses another package's entry for re-runes had to name the framework, and so could not be shared. The convention was there (`FOR_RUNES` in `follow.ts`); the form without a framework is its neutral name, put in by `ownImports` in the same pass and by the same rules as `@re-runes/core/runes`. It goes by the form of the name and not by a list, so re-runes knows no such package. The form is exact: an optional scope, a name, `/re-runes`, and nothing after it. A relative or absolute path, `@/re-runes` and `@acme/re-runes` (a package of that name) are none. An alias such as `src/re-runes` cannot be told from a package, and the docs say so. A file is parsed for it only if it has such a name in quotes.
- **The scan of imports puts the framework in too** (`specifiersOf` in `follow.ts`, with `ownEntry` of core). Vite rewrites a file before the scan, but the webpack loader, Turbopack, Rollup and esbuild scan the source as it is, and every bundler reads the plain files behind an import from the disk. Without it a component that reads what `bind(api)` made in a plain file would show its first value for ever, as in M64. Tests: `follow.test.ts` and `next/loader.test.ts`.
- **No symbol names a member of `Resource`, `ResourceGroup` or `Persisted`.** esbuild and webpack take a computed name for a side effect, and keep the class in an app that never uses it (3.4 kB gzip for `Resource`). What is internal has a plain name with an underscore. A test in `side-effects.test.ts` bundles `ReactiveMap` alone.
- **Its types are those that all three meet**, checked in each package's `runes-file.test`. `ReactiveMap` and `ReactiveSet` are a `Map` and a `Set` there, since Vue's are its own classes.
- **The first read of deep state costs what it makes for each object**: no single place was slow. A profile of 1,000 objects with an array each, made and read once, had a quarter of the time in the garbage collector, and the rest spread over the copy, the proxy and its bookkeeping. What could go without a change of behaviour is gone: seven objects for the traps of each proxy (now one), a property definition for each plain property (now a write), a second pass over the keys for state inside, a descriptor read twice, and a signal for the keys that nobody follows. With each list in a job of its own it went from 3.2 ms to 1.8 ms, against 0.7 ms for Vue's `reactive`; by the audit's script, with 20 lists in a row, from 5.5 ms to 3.3 ms (production build, Node 26, medians).
- **What is left of that cost has a purpose.** Vue keeps one proxy for each object and writes to the object that it was given. Here each object is copied, so that a write never reaches the caller's, and has a version, its parents (what a render snapshot and an effect on a whole object need) and a `WeakRef`, so that a parent is not kept alive. A `WeakRef` keeps its target until the running job has ended, which is why many lists in one job cost more for each. Data that is only shown is cheaper in `$state.raw`, and the answer of a `resource` is not wrapped.

### Decisions from M64 (a resource bound to an HTTP client)

Asked for by the owner, who writes torioki too. The names `follow`, `bindResource` and `fetchClient`, and that `fetchClient` has no writes, are the owner's decisions of 2026-12-29.

- **Three parts, so that core names no client.** `follow` is an option of `resource`. `bindResource(client)` gives a `resource` whose source gives the call. `fetchClient()` is the client for plain `fetch`. torioki's `bind(api)` is built on the second, in torioki. A resource stays a resource: its cache is by source value, and it is not rebuilt on a client's cache, where `set()`, `invalidate()` and `staleTime` mean other things.
- **`follow` is given the resource, and returns what ends it.** `follow: (resource) => stop`. A function that only marks the answers old would be enough for a cache, but a WebSocket that carries a price needs `update()`, and one that carries the whole answer needs `set()`. It is the object that the app has, so nothing new is to be learned.
- **`follow` runs while something reads the resource**, from the first reader to a microtask after the last, as the effect of the source and the listeners of `refetchOnFocus` do. So `StrictMode`, and a component that replaces another, make one subscription. It never runs on a server, where nothing reads. It runs while `when` gives `false` too: `invalidate()` acts on what is kept then, and a follower that started only with `when` would miss what came before.
- **A throw of `follow`, or of what it returned, is reported with `console.error` and stops nothing.** The resource has an answer to show, and a listener that cannot start is no reason to hide it. In production too: a `follow` that fails silently shows old data with no trace.
- **A client is `{ send, follow? }`.** `send(call, { signal })` gives the parsed answer. `follow(old, shown)` is called while one of its resources is read: `old()` marks that resource's answers old, and `shown()` gives the call that it shows now, or `undefined`. A client that drops by tag compares with `shown()`. One that has no cache leaves `follow` out. Both are functions and not the resource, so that a client is written against nothing of re-runes.
- **`old()` marks every kept answer of the resource old, not only the one that is shown.** The kept answers of the other source values are other calls to the same client, and a drop that reaches the one that is shown most often reaches them. The cost of marking too many is a request when one is read again, and the cost of marking too few is old data.
- **`bindResource` is made from the `resource` of its package.** Vue and Angular wrap core's `Resource`, so core has `bindWith(resource)` and each `reactivity` entry exports `bindResource` of its own. `@re-runes/core/runes/reactivity` has the stand-in.
- **A call is plain data**, as every source value is: it is the key of its answer. A `URL`, a `Headers` object or a `FormData` in a call throws where the source gives it, with the message that names the resource. A client whose calls are not plain (torioki's may hold a `URL`) writes them as plain data before it hands them on. No `key` option was added: two ways to key a resource are one too many.
- **The type of the answer is named, or carried by the call.** `resource<Todo[]>(() => '/todos')`, or a call with `'~data'?: T`, which is how Hino's typed client and torioki mark a call. With neither it is the type of `initial`, or `unknown`. `'~data'` is only a type: no code reads it.
- **`fetchClient` does what every app writes around `fetch`, and no more.** A base URL, headers (an object, or a function for a token that changes), a query as an object, a body as JSON, and the answer parsed by its `content-type`. An answer that is not ok throws an `HttpError` with `status` and the parsed `body`, so that `error` of the resource can be shown. No retries, no time limit, no cache: torioki has them.
- **`fetchClient` has no writes that tell its resources.** A `post()` that marked a path old would be torioki's cache built a second time. A write is a plain function, and `resourceGroup` with `invalidate()` says what it made old. `send` does take a `method` and a `body`, since a read may be a `POST` (a search, GraphQL).
- **On a server `fetchClient` is made for the request**, with its `fetch` and its headers, as the resource is. One of a module has no cookie of the visitor, and with a function for `headers` that reads one it would have another visitor's. The docs say so; nothing can check it.

- **The scan of imports takes a file that binds a resource for shared state** (React, found in the review of M64). `resource` of the entry is refused at the top level of a file that is not a rune file, because a component that imports it there is not compiled to follow it. What `bindResource` gives has a name of the app, so the compiler cannot refuse it, and a component that read such a resource of a plain file showed its first value for ever, with no error. `sharedImports` (`follow.ts`) now answers yes for a plain file that imports the `reactivity` entry and calls `bindResource(`, and for a plain file that imports another package's entry for this one (a specifier that ends in `/re-runes/react`, as `torioki/re-runes/react`, whose `bind(api)` and `query(api, …)` have the same shape). So a file that imports the app's `http.ts`, directly or through plain files, is compiled as one that imports a barrel to a rune file. Test: `runes/bound-plain.test.tsx` and `follow.test.ts`. Vue and Angular follow a read wherever it is, and need none of it.
- **`follow` starts when the resource is followed, not before.** `#begin()` sets what stops the resource before it runs `follow`, because `invalidate()` fetches only for a resource that is followed. A `follow` that calls `invalidate()` as it starts, for what it missed while nobody read, marked the answers old and fetched nothing: torioki's bound resource found it, with its count of drops. Test: core `resource-follow.test.ts`, "an `invalidate()` as it starts".
- **`HttpError` and two copies of the package.** `error instanceof HttpError` is false for an error of the other copy (ESM and CommonJS in one process). That is the case that the copies warning reports, and a `Symbol.hasInstance` on the class would be a computed member, which keeps the class in every bundle ("an app that uses resource alone has nothing of fetchClient"). `error.name === 'HttpError'` holds in both.

### Decisions from M65 (the types of what the shared compiler writes)

From the audit of 0.17.1 (`notes/AUDIT-2026-12-30.md`, A-1 and A-5).

- **Compiled output is type-checked, not only parsed.** An Angular build checks the types of the file that the compiler wrote, so a wrong type there is a build error in a file that the user wrote correctly. `packages/angular/test/compiled-types.test.ts` puts each input into one TypeScript program twice, as written and as compiled: an input with no error as written must have none as compiled. It runs the hostile list of the shared compiler and a list of type positions. A new case of types goes into that list.
- **A `typeof` of a rune variable is found by its own pass.** Babel's scope lists a reference in a type alias or a type argument, and none under a type annotation, so `binding.referencePaths` alone missed `const a: typeof n`, a parameter, a return type and a `declare`. `rewriteTypeQueries` visits every `TSTypeQuery` and asks the scope which binding the name has there, so a parameter of the same name is left alone.
- **The React transform does not rewrite a `typeof`.** Its types are checked on the file as written and erased from the output. A test says so (`rewrite.test.ts`), so that this difference between the two transforms is not taken for a bug.

### Decisions from M67 (a failed `load()` that the server can see)

From the audit of 0.17.1 (A-2). The form `load({ throw: true })` is the owner's decision of 2026-12-30.

- **`error` and `loading` keep showing the fallback on the server**, also after a `load()` that failed. The browser shows the fallback while it hydrates, and `dehydrate()` gives nothing after an error, so HTML that showed the error would not match the first render of the browser. The audit's first proposal, to let `error` read the real state there, was dropped for this reason.
- **`load({ throw: true })` rejects with what the request threw**, on the server and in the browser, with the outcome of the newest request if its own was replaced. `load()` without it is unchanged and never rejects, so nothing breaks. An idle source gives `undefined` in both forms: with the option, `undefined` means idle and nothing else.
- **A `load()` that `clear()` cuts off takes no later answer.** It gives `undefined`, or rejects with an `AbortError`: the request after a `clear()` is the next user's. A change of source still gives the newest answer, as documented.
- **The error is not carried to the browser.** An error is not plain data, and a browser that asks again after a failed request of the server is the better default. An app that wants the error page from the server throws in its loader.

### Decisions from M68 (the request guard of Angular by default)

From the audit of 0.17.1 (A-6 to A-8). That `ng add` may edit the server config is the owner's decision of 2026-12-30.

- **`ng add` adds `provideRunesServer()`**, since a guard that needs a step that nobody is told about is off in most apps. It starts from the `server` entry of the build target (`main` of a webpack `server` target), and takes the first file with a call of `provideServerRendering(` among the entry, what it imports, and what that imports. It edits text, not a tree: the provider goes after the closing parenthesis of that call (found past strings and comments), and the import after the last import. The byte order mark and the line ends of the file are kept.
- **A config that it does not recognise is not touched.** It prints the two lines to add. A wrong edit of a server config is worse than none, and the warning below still says that the guard is missing.
- **It runs on every `ng add`**, also when the builders were changed before, and a file that names `provideRunesServer` anywhere is done.
- **A server with no guard warns once, in development.** The body of a compiled rune file starts with `moduleStart`; Angular's own, in `internal.ts`, asks a task later whether `provideRunesServer()` was called. A task later, because the server config is a module that may load after the rune file. It is in the Angular package and not in core: React sets its check by itself, and Vue's compiler writes no module markers.
- **The flag is on `globalThis`, under `Symbol.for('re-runes.angular.server')`**, so that an ESM copy of `internal` and a CommonJS copy of `server` read one flag ("Two copies of a package"). It only silences the warning. The guard itself is still core's check, with what that section says of two copies.
- **Not under a test runner.** A unit test without a DOM looks like a server and has no requests to keep apart, so nothing is said when `VITEST` or `JEST_WORKER_ID` is set, or `NODE_ENV` is `test`. A production server says nothing either: the warning is for the time when the app is written.
- **The budget of the Angular package went from 8,300 to 8,700 B** for the warning, the root effect of a module-level `$inspect` (M66) and the flags of `stop()` (M66). M70 sets the budgets for 1.0.

### Decisions from M69 (what was left open before 1.0)

The four items that section 11 of the plan of 0.13.0 left open, taken up by the audit of 0.17.1.

- **`$inspect.trace` stays a compile error in Angular** (the owner's decision of 2026-12-30: no trace that is only half true). A trace says which followed value changed. Core's graph can say it for an object or an array, which is core's proxy. A number or a string in `$state` is a native signal: it has no name, and what a consumer read and at which version is in the nodes of `@angular/core/primitives/signals`, whose shape is not public and has changed between major versions. A trace of the objects alone would be silent for the commonest state, and read as "nothing changed". The item is closed.
- **`ReactiveMap` has `getOrInsert` and `getOrInsertComputed` as methods of its own**, on every engine, and in its types (the shared entry `@re-runes/core/runes/reactivity` too). Before, core defined them only where the engine's `Map` had them, so that the engine's own would not pass by `set`; a type could not promise them. Vue's `ReactiveMap` had them already.
- **`ReactiveValue` is exported** from the `reactivity` entry of every package: what `MediaQuery` and the window values are built on, for a value of the app's own with `current` and a fallback for the server. In Vue and Angular it is a subclass that reaches the framework through the bridge, as `MediaQuery` is.
- **Compiled output is frozen at each minor version, and run against the current runtime.** `packages/{react,vue,angular}/test/frozen/src` holds fixtures; `npm run freeze` writes what the compiler of the version gives for them into a folder named after the version; the frozen tests load every folder and run one scenario on each. No plugin of the tests touches those folders, as no bundler plugin touches `node_modules`, and the type check leaves them out. A folder is never changed. The first is 0.18.0, to prove the mechanism (a changed argument or return value of a helper was tried by hand in each runtime, and each failed its test); the promise itself starts at 1.0.

### Decisions from M70 (the size budgets)

From the audit of 0.17.1 (A-4): two packages had under 1% of room, so the next fix in either had to raise its budget, and a budget that is raised in every change says nothing.

- **Each budget has about 5% of room, set once, at 0.18.0**: core 39,000 B (37,058 used), react 51,700 (49,228), vue 12,000 (11,372), angular 9,100 (8,629), transform 12,500 (11,898). A fix fits. A raise is still made on purpose, in the change that grows the package, and says why here.
- **The budget is of the package, not of what an app ships.** It sums every ES module file of `dist`. In `@re-runes/react` the largest file (25.6 kB of the 49.2) is the compiler, which runs in the build and reaches no browser; the runtime chunk is 9 kB. So no weight was taken out of the React runtime: a look at where the bytes are found none that is the runtime's to give. What an app pays is held by the tree-shaking tests (`side-effects.test.ts`, the bundler tests), which fail when an unused export is kept.
- **`npm run size` prints the room that is left**, in bytes and percent, so that a package that nears its budget is seen before it fails.

### Decisions after M70: a value of `createSubscriber` in a field of a class

Found in an app with a query of torioki in a class field: `start` never ran, and the component kept the first value.

- **A plain object with getters in a `$state.raw` field is followed by what its getters read**, as one of a module or of a factory is. A component follows an instance through its version. A held instance passes its changes on to that version, and a plain object had nothing that did, so what its getters read reached nobody: a value of `createSubscriber`, and also the state of a factory's object. `HoldingSignal` (`proxy.ts`) now follows a computed of the getters (`getterView`) while the instance is followed, and gives the instance a new version after each change. A new version and not a subscription of the component, because React Compiler and `memo` go by the identity of the view: with a subscription alone, a method's result and a `memo` child would stay old.
- **Once a component has read the field, private or not** (`markRead`, as for an instance in a `#private` field). `start` runs for the first reader, so an object that only a handler uses, or that no component has read yet, starts nothing. All getters of the object count then, as for one of a module.
- **The mark goes by the field.** An object that replaces another is followed at once, the old one stops, and a write to another field stops nothing.
- **While nobody follows the instance, `refresh()` looks** whether the getters would give something else, and renews the version without telling anyone, since that is in the middle of a render. An app with no such field pays one test of a flag.
- **A component that reads single keys of an instance of a module** (`keySources`) follows the getters themselves.
- **Left out:** an object with getters in a `$state` field, which is deep state (a form with a getter for its full name is the common case, and would be computed and followed twice); a getter or a method of the class that calls `subscribe` itself, which is state outside the instance; an object of a class with no runes. `docs/limits.md` names them. Vue and Angular follow all of these, as a read reaches their own reactivity there (`outside-held.test.ts` of each).
- Tests: `runes/outside-held.test.tsx`, core `outside-held.test.ts`, and the kinds `heldField` and `heldFactory` of the hostile matrix.

### Decisions from M71 (a list that grows, and a resource for each key)

Asked for by the ports of Docmost, Chartbrew and Umami. The design, with the rules and the tests by name, is `notes/DESIGN-pages.md`.

- **Exports of their own: `pages`, `bindPages`, `keyed`.** Not `resource.pages` and `resource.keyed`: a property that is assigned to a function is a side effect to a bundler, so every app with a resource would ship both. Test: "an app that uses resource alone has nothing of …" (`side-effects.test.ts`). They are in core and not in torioki, because neither names a client.
- **A list of pages is one answer of a `Resource`.** `Pages` extends it, and the answer of a source value is the array of pages so far. So the cache, `update()`, `begin()`, groups, `when`, `follow` and hydration are those of `Resource`, and the number of pages belongs to the source value with no count beside it. The other form, a count in the source, makes an answer for each count, and `update()` reaches one of them.
- **`next` gives the cursor, and the source takes none.** With `bindPages` the cursor is the next call. A source that took a cursor would run again for each page, and read state as it is then: page 2 could belong to another filter than page 1. For the same reason `Pages` copies what the source gives (`snapshot`), so that a later page is asked for with the values of the first also where nothing follows the source, or where it is followed a task later (Angular).
- **"Old" for `more()` is `stale`, not age.** `staleTime` is 0 by default, so by age every list is old at once, and `more()` would ask for the whole list each time. A list that was invalidated, or that is asked for now, is asked for whole with one page more. Otherwise old pages and a new one would be stored as a fresh answer, and the invalidation would be lost.
- **A page that was asked for is not lost to a request for the list.** A `refetch()`, an `invalidate()` or a `load()` that takes the place of a running `more()` asks for one page more than is kept (`#grows`), and the promise of `more()` follows it. With no reader an `invalidate()` asks for nothing, so the request is marked (`Request.old`): its page is added and the list stays old, and a reader that comes meanwhile starts a whole request in its place. Tests: "a request for the list while `more()` runs" (`resource-pages.test.ts`).
- **`more()` is a request of the resource like any other**, whose result is a function of the answer that is kept when it comes. So a new source value, a `set()`, a `clear()` or the last reader going drops it, and an `update()` made meanwhile stays. Whether it runs is compared in `#write` beside `current`, `loading` and `error`: with `keepPrevious` and a new source value that loads, it is all that changes.
- **The seams in `Resource` are methods with an underscore** (`_kept`, `_answer`, `_growing`, `_grow`, `_held`), marked `@internal`, as `_write` is (M63).
- **`of(key)` may make a member while a component renders** (`asModule`, `guard.ts`). A member is module state that is made late, so the creation guard is lifted for `make` alone, and no microtask is needed to end it. It holds to invariant 2: a new member has no reader and asks for nothing until the component subscribes at commit.
- **A component follows a member with no code of its own for it.** `keyed()` gives a plain object with methods, which the compiled component wraps. What a wrapped call reads is recorded, and an instance that it gives back is read by its version (`makeWrapped`, `frozenView`). Test: `runes/keyed.test.tsx`, K1, with and without React Compiler, and the kind `member` of the hostile matrix. A plain object with getters would not be followed this way, so a member is a `Resource`.
- **`max` counts only what nobody uses, and waits a second.** The members in use are not part of the count, or a page that shows more than `max` would leave nothing kept beside it. A member that is read or has a request is never dropped, or two members of one key could be on the screen. A component reads its member at commit, though, and until then nothing says that it is used. A list of 200 comments by 80 people would have dropped the first people before it had rendered the last, and made them again for their next comment. So a member that was asked for within the last second stays. It is a comparison of times and no timer. A first render can take longer than that, so a member that gets its first reader after it was dropped is put back (`_taken`, D-62); before, the next render made another, which asked again. Nor is another made for its key while somebody has it: `of` finds it through a weak reference (R-2).
- **On a server `of(key)` keeps nothing**, and the guard is not lifted there: a member belongs to what asked for it, so a Server Component may `load()` it.
- **In Vue and Angular a member that was read is never dropped.** Nothing there says that a reader has gone. `make` runs outside the scope of the component (`effectScope(true)`; `forEver` in `angular/src/internal.ts`), or the member would be released with the component that asked first. Development warns once when more than `max` were read. Counting readers by scope and `DestroyRef` is a later step.
- **The budgets**: core from 39,000 to 42,200 B (40,418 used), Vue from 12,000 to 12,100 (11,560), Angular from 9,100 to 9,250 (8,815), for the three functions. Each is what is used plus about 5%. React's stays.

### Decisions after M71: the priority of an update

Found in the port of Docmost (D-44): an editor made in the render of a route change said so in a timer, the write reached a component of the old page, and the route change started over about 700 times, until React forced it after 5 s.

- **The cause:** React updates a reader of `useSyncExternalStore` in `SyncLane`, whatever made the write, and a sync update throws away a transition that is still being rendered. Only a write to state that a *mounted* component reads does it. State that nothing reads restarts nothing, and state that only the unfinished screen reads makes React render it once more, at once, and then commit.
- **A write is now told through `setState`** (the setter of the `useState` that holds the `ScopeStore`, so no hook was added), and React gives it the priority of its cause: sync in an event or `flushSync`, default in a timer or a promise. React lets a transition end before a default update (`getNextLanes`). `useSyncExternalStore` stays: it checks at the end of a concurrent render that what was read still stands, and gives the server snapshot.
- **No tearing on the screen.** The transition can commit new state beside a mounted reader that still waits (`behind`). The layout effect of every rune scope then updates the readers that wait through the store's listener, which is sync, so React renders them before the browser paints. Layout effects of that first commit can see the difference in the DOM. Readers of the commit itself are taken out of `behind` in `useInsertionEffect`, which runs before all layout effects.
- **Still sync (`maySetState`):** a write inside `startTransition`, where `setState` would show it only with the transition; one inside an effect of ours, which runs when no render is unfinished; one during a render; and all of them if React's internals cannot be read. So a write inside `startTransition` in such a timer still loops, as does one in a DOM event, where `setState` would too. So does any write that a render causes when that render is not a transition (content that suspended outside one, or a hidden `<Activity>`): React lets only transitions end before a default update, and nothing ends this loop. It was so before this change. `docs/limits.md` says what to do.
- **Two copies:** `behind` (React) holds the readers of its own copy, and `renderWaiting` (core's `graph.ts`) holds the callback of the copy of `@re-runes/react` that registered last, so with two copies on one core `clear()` renders only that copy's waiting readers first. The copies warning covers it ("Two copies of a package").
- **`clear()` and `invalidate()` of a resource** look in a microtask whether their reader is gone (M62). They first have the readers that wait updated at once (`renderWaitingReaders` in core's `graph.ts`), or a route that was left after an `await` would be asked for again.
- **No development warning:** React gives no sign that a render started over, and what is left needs a write in a transition or an event that a render caused.
- **What is seen of it** is what is seen of `setState`. 72 tests of torioki failed on it: their helper flushed with an empty `flushSync`, which does sync updates only. With a helper that uses `act` all pass, on 0.20 too, so nothing is lost or late beyond that.
- Tests: `runes/transition-writes.test.tsx`, and a row of the hostile matrix.

### Decisions after M71: what the ports of three apps found

- **A family of `keyed` that is not an export itself is followed by its identity, as one that is** (U-21, D-41). React Compiler keeps what `family.of(id)` gave for as long as the family is the same object, so telling the component of the read is not enough: the component needs a family that records and is replaced. An import that is a family had that, as any object with methods. Now a component also gets such a stand-in for a family inside a plain object or array (at any depth, frozen, or given by a getter), in what a function that it calls gives, and in what `useFactory` or a context store made (`Recorder` in `runes.ts`). Only families: a stand-in for every object with functions in it, such as the columns of a table, would change the identity of the app's own objects. Core notes each family that is made (`family.ts`), so an app with none looks for nothing, and an object without one is looked into again only after another family was made. A family in a field of a class instance, in a `Map` or in `$state` is not followed; development warns ("does not follow that state").
- **A call that React Compiler skipped keeps what it had read** (found with U-21). `f(a)` and `f(b)` in one component: when only `b` changes, only `f(b)` runs, and what `f(a)` had read was forgotten. With fewer calls than before, the reads of before are kept, and the next render makes all calls again, which forgets a call that is really gone. The next render gets another function or object for that, so it is done only when the calls that are left did not read all that was read before: else a hook that keeps something for a client, as `useQuery(api, url)` of torioki does, made it again and sent its request twice (U-35). Known gap: a skipped call beside as many new ones looks like a call whose argument changed, and is still forgotten, since #12(c) of `concurrency.test.tsx` wants the old reads dropped at once there.
- **A list that a function gives is looked through for state once** (C-15), until something that the function read changes, or the list has another length. Not an object, but the lists in one are. `config.user = user` puts state into an object with nothing to see it by, and without React Compiler the next render has to find it. State that is put into a row of a list that was looked through (`rows[0].user = user`) is missed in the same way until the list is replaced or changes its length; to find it would be to go through all rows on each render again. React Compiler keeps the whole result for as long, so this adds no staleness that it does not have. Only a result that holds no state is remembered. **An object that one of the sources read holds as its value** (`isHeldRaw`: a `$state.raw` variable or field) is remembered whole, as such a value is replaced and not changed, which is what `$state.raw` says.
- **`metaOf` takes no for an answer** (U-7, D-15). It asks objects of the app for our symbol, and one that is a `Proxy` may throw, or answer any key with something. A throw means "not state", and `Meta.is` tells ours from another answer.
- **A render that React repeats at once follows what the run before it read** (D-63). Under StrictMode, and after a state update while rendering (also in production), React runs the component again with the hooks and the memo cache of the first run. React Compiler, or a `useMemo` with the client and the address in its deps, skips `f(b)` there, so the run that is committed recorded nothing for the new argument: the component went on following what `f(a)` had read, and a new member of a family never asked. What the run before read is now carried over (`carry`).
  - **Nothing gets another identity for it.** The first fix gave the repeat other functions, so that all calls were made again. A hook that keeps something for a client then made it twice, and one that throws a promise that it keeps for a client never came back.
  - **Only a repeat carries.** A transition that was thrown away must leave nothing followed (invariant 2). A repeat is told by what React keeps: an object in a `useMemo` whose dep grows with each commit (`useRepeated`) is the same one in a repeat, and a new one in a render that starts from what is committed.
  - **Too much may be followed for a while**, when the two runs called with different arguments. A change of it makes all calls again and forgets it.
  - Tests: D-63 in `runes/keyed.test.tsx` and `runes/ports.test.tsx`, and the row "an argument that changes" and the kind `call` of the hostile matrix.
- **Components that have not committed share what they get for a client** (R-1). React throws the state of a component away when it, or something below or beside it, suspends as it mounts. Each retry made another stand-in, so a library that keeps the promise it throws for each client never found it. What a mount is given for a function or an object with methods (`Recording`, `unmounted` in `runes.ts`) is now kept outside the component, weakly by the client. A mounted component keeps its own (`wrappers`, `staged`) until the next commit, for a retry after a change of state.
  - **It is replaced when what was read in those renders changes.** A promise that was asked for with the old token is not taken for the new one. A client whose own answer changes what it reads gets another identity then, as one of a mounted component always did.
  - **Only renders of the same component or hook share** (`type`). A component and its own hook, or a parent and the child that it gives a render prop, would otherwise have one function, and nobody could tell whose call it is.
  - **The call says whose it is, not the client.** `withRunes` keeps the scopes of the component that runs (`frame`), and a call records for all of them that were given the client: a function that a hook made may run after the hook. A component that was given a function (`givesFunction`) may make the call of another one of its kind, as a tree with a render prop does, so up to 50 others that are rendering record it too. Where a child that the plugin did not rewrite makes the call, all that render with it do. They follow what was read until their next render. Too much costs a render, and too little is a component that never updates. The families in what such a function gives ask the same question at each call, and do not belong to one component.
  - **Not on a server**, where the next component to ask may be of another visitor.
  - **Not for an object that holds a family of `keyed`**: what it gives is made for each render (`Recorder.renew`). A family that is an import itself is an object with methods, and is covered.
  - **What was read is noted for as long as the function may be given to another mount**, also by a component that has mounted since: a client that read its token late is another one after a change of it. The version that was read first counts.
  - The components, and the sources that were read, are held weakly. A source that is gone cannot change any more, so it is taken as unchanged.
  - Tests: R-1 in `runes/ports.test.tsx`, and `runes/shared-client.test.tsx`.
- **An import that is plain data is not read through a hook** (U-6). React Compiler takes a constant, and no call, in a `case`, a computed key and a default in a pattern, and wants a call in a `useMemo` to be named in its deps. The scan (`scanImports`) parses the plain file behind an import, and an export that is a `const` of literals (or an enum, a CSS module, JSON) is left as it was written. The rule is: when in doubt, not a constant, because a compile error is seen and a component that no longer follows its state is not. So an object, a list or an enum counts only if each use of its name in its file is one that is known to only read: a member that is a string or a number, a comparison, `Object.keys`, a copy, a part of another constant (which then answers for both). Any other use (`install(X)`, `merge(X, s)`, an alias in a function, a write in a pattern or through `any`, a namespace of the same name) lets go of it. `as const` does not help, as it is gone when the code runs; an `Object.freeze` of plain values does. What another file writes into the object is not looked for (`docs/limits.md`): the scan would have to read every file of the app. A name that a file exports itself is never looked for behind its `export *`. It has to be shown to be data. "Not known to lead to state" is not enough: state that comes through a `.tsx` file or a package is not seen by the scan, and is followed today when the file has other state. So an empty place in an object (`{}`, `null`) is not data either, as state may be put there. A constant of a package, of a `.tsx` file or of a rune file (which would then be watched, and each change of it would build its importers again) is still read through a hook. `packages/transform` rewrites no imports, so it does not have this.
- **`follow` runs while a `load()` runs too, not only while something reads** (D-52). A client that counts drops reports the one that was missed when `follow` starts. That was at the reader, after `load()` had sent its request, so the request counted as older than the drop, was given up and sent again. Core cannot tell such a report from a drop that came after `load()`. Now `follow` starts before the request of a `load()`, so the report comes first, and a drop while the request runs is heard when it happens and still makes the answer old. A reader that comes meanwhile takes over the same subscription. A `refetch()` with no reader does not start it: nothing waits for that one. The cost is that a prefetch opens what `follow` opens (an `EventSource`) for as long as it runs.
- **What a component gets from a function is looked into for a family** at each render that made a new result, once the app has a family. Objects that were looked into are skipped, so a new list of rows that stay costs little (20,000 rows: 27 ms a render without the look, 31 with it); one of new rows costs a second pass (29 and 57). Properties are looked at without running getters.
- **`max: 0` of `keyed` drops a member with its last reader** (D-36), and not at the next new key, as a larger `max` does: a list that is closed and opened again has to start at its first page, with nothing asked for in between. So a member whose last reader left is the one kind that `of` does not find again (R-2): a render that still has it reads that one, beside the new one.
  - The resource says so (`_left`), from where `follow` ends: after the microtask in which another reader may take over, and once no `load()` runs. So a component that replaces another in one commit keeps the member.
  - It does not wait for the second of `max`, which cannot tell a render that has yet to commit from a component that has just been closed. A render that still holds the member puts it back when it reads it (`_taken`). If another was asked for meanwhile there are two, which is two requests and no wrong data.
  - One that was never read does wait the second, from the end of its `load()` if it had one, or what was loaded ahead would be gone before its component renders. In Vue and Angular no reader is known to go, so only those are dropped.
  - Tests: "`max: 0`" in core `keyed.test.ts` and `runes/keyed.test.tsx`, and the kind `memberBrief` of the hostile matrix.
- **`refetchOnReconnect` is what `refetchOnFocus` is, unless it is given** (D-46). So `refetchOnFocus` alone means what it did, and either can be had without the other.
- **An answer that a client dropped while nobody read it: `isOld(call, at)`** (U-22), an optional member of `ResourceClient`. The client could say so only in `follow`, which starts at the commit, so the first render showed the old answer as settled. Calling `follow` in a render would open what it opens (an `EventSource`) for a render that may be thrown away (invariants 2 and 3); `loading: true` in the first render for every client with a `follow` would flash for a fresh answer; following for good after the first reader would never let go. So the client is asked, and only answers:
  - It is asked in `#isMissing`, where `loading` is projected and where a request is decided, so the two cannot disagree. A render writes nothing by it. `#move`, which runs at the commit, marks the entry `stale`, for good: the request for a new answer may be given up, and the client may then count that request.
  - `at` is when the answer was *asked for* (`Entry.sent`), not when it came, or a drop between the two would be lost. A list keeps the time of its oldest page through `more()`.
  - A drop between a render and its commit: that render read `loading: false`. `#settled` remembers it, and the start then tells the readers.
  - Not asked on a server, nor for what hydration shows, and only once the resource is made: the HTML has to match, and the server's client has dropped nothing of this page's.
  - It is not an option of `resource()`: `bindResource` hands it over as `_isOld`, which is in no public type. What it throws is written to the console, and it is read with nothing followed. Not in the hostile matrix: no new way to follow state. Tests: "isOld" in core's `resource-client.test.ts`, U-22 in `runes/ports.test.tsx`.
- **An edit of a rune file with state is a full reload in Vite** (C-22). Keeping the state over the update would have to match variables whose shape the edit has just changed, and a wrong match is worse than a reload. `stateReload` in `@re-runes/core/vite` serves React and Vue.
  - A file holds state if something in it calls a function as the module runs (`$state(...)`, `keyed(...)`, `createStore()`), apart from a few that hold nothing. Too much is a reload, and too little is lost data with no message.
  - A plain file that such a file imports counts too, as an edit of it has the rune file run again. The search goes up the importers and stops where a module accepts the update itself.
  - Only the browser's modules: on a server the module simply runs again. Next.js gives a loader no such hook, and the docs say so.
  - Tests: `vite-reload.test.ts` in React and Vue, with a real dev server.
- **`include` and `exclude` of the plugin** (D-20), in all entries. A path is turned into a regular expression once, in `options.ts`, and given to the loader of Next.js as plain data: Turbopack takes no functions or expressions, and one rule for all entries cannot differ between them. A path of a folder stands for what is in it, where the globs of other plugins match nothing without `/**`. What is left out is not compiled, and that is all: `@re-runes/core/runes` still gets its framework there, and development warns of state that such a component reads.
  - **What only event handlers use is not read in the render.** It was read and followed for nothing, and threw for a module that a test mocks in part. Outside a render the binding itself gives the live state, which is what the hook's value gave there. A function counts as a handler if it is the value of an `on…` prop, or if all uses of its name are. A prop called `onRender…` is not one. As with the keys, the name is trusted: a child that calls `onFormat` as it renders is not followed (`docs/react-compiler.md`).
  - Tests: `options.test.ts`, and `OnlyHandlers` and `NamedHandler` in the fixture `read-keys`.
- **A computed key is followed alone when it is known before the component reads anything** (U-5). M12's reason stands: reads are not tracked at run time. So the transform passes the value of the key, `useModuleRune($$scope, record, [id])`, where it can be told at the top of the component (`knownKey`): a parameter, a field of one, a literal constant of the module, a `const` of the component's own body, or a template of these. For a `const` the hook call goes after its declaration, if no `return` and no other use of the state comes first. Anything else follows all of the object, as before.
  - **A field of a parameter is read with `?.`**, as the code that checks for it comes later. Only of a parameter: what a hook gave may mind being read (a query that tracks its fields, or a getter that throws a promise). Never `current`: that is a ref, and React Compiler gives up on a component that reads one in a render.
  - **For `get` and `has` the keys go in a fourth argument**, as the transform does not know a map from an object with a method `get`. `ReactiveMap` and `ReactiveSet` have a source for each key (`ASKED`), which they already had for effects. A class of the app's own that extends one may read anything in its `get`, so it is followed whole.
  - **A handle is kept by its sources, not by their versions alone.** A key that nobody read for a while gets a new source, which counts from 0 again, and React Compiler would take the old handle for the same value.
  - **Not on a server**, which follows nothing: there is a source for each key that is asked for, and a visitor may ask for any.
  - Tests: `runes/narrow-keys.test.tsx`, the fixture `read-keys`, and the kinds `computedKey` and `mapKey` of the hostile matrix.
- **The files of one build share what the look at their imports resolved and read** (D-21, `Looks` in `follow.ts`). Each transformed file looks through all that it imports, which in an app of 600 files that import each other through barrels was 345,000 calls of `resolve` and 184,000 of `read`; it is one for each import and each file now. The answer itself is not kept: what a file leads to depends on where the look began, and each file has to watch all that it went through.
  - A change drops the file's content, and a new or deleted file, or a change of anything that is no source file (`tsconfig.json`), all that was resolved. Vite calls `watchChange` before it updates anything. Each `buildStart` begins anew. A component that was transformed between a write and its event is transformed again, as it watches the file.
  - One for each environment of Vite, as they may resolve differently. Vite 5 does not say which it is for, and the webpack and Turbopack loaders have a file system that caches: there each file still looks for itself.
  - Tests: `follow-shared.test.ts`.
- **`ensure()` joins, `load()` asks anew** (D-38). `load()` is documented to fetch for the source as it is now, and apps use it for that, so joining is a method of its own. `ensure()` gives a fresh answer also while another request runs, or after a refetch of it failed: it asks "is there something to show", not "what is newest". It does not join a request that `invalidate()` came after. `refetch()` gives its answer, or `undefined` and not the answer of before, so that a caller can tell. The promise of a request ends when it is aborted: a fetcher that ignores its signal held up every `load()` that it was replaced in.
- **M72: whose data `current` is.** `previous` is a read of its own and not worked out from `loading`, since a refetch of
  the same value is `loading` too. It is `true` only when there was data to carry:

  | Case | `previous` |
  |---|---|
  | No `keepPrevious` | always `false` |
  | New value with no answer, `keepPrevious` | `true`, until an answer, `set()` or `patch()` for that value, or `clear()` |
  | The value before had no answer either | `false`: `current` is `initial` |
  | The source is idle, `keepPrevious` | `true`: the data is of the value before |
  | New value with a kept answer, also a stale one | `false` |
  | The request for the new value fails | stays `true`, with `error` |
  | `pages` | as a resource: `more()` adds to the list of the same value, so `false` |
  | A member of `keyed` | each key is a resource of its own, so nothing is carried between them |
  | Server, and hydration | `false`: a server has one value, and what it gave is the answer of that value |

- **D-31, `moreError`.** `error` keeps what a failed `more()` threw, as before. `moreError` is the same value when the
  request that failed was one that grew the list, so a component can put "try again" under the last row.
- **M73, `onError` belongs to a group.** A group is already what an app names its resources with, and an option on each
  resource would be the wiring that it is to save. It is called after `error` is written, untracked, once for each
  request that failed and is still the newest. A group has no members on a server, and `onError` is not called there.
- **`patch()` before the first answer keeps an entry that is stale and marked as `initial`**, so a reader still asks and
  `dehydrate()` does not give it. It does not stop a running request, as `update()` does not.
- **`refetchInterval` is one timer for a resource**, in what runs while it is read. A turn with a request still running
  is skipped, and one missed in a hidden tab is made up once.
- **A source that a render asked for and that nothing listens to is dropped after 10 seconds** (review of U-5), when the
  same object or map has grown past twice what it held. A render cannot tell that it will be thrown away, and a timer
  would run for each. A render that commits later than that finds another source, and renders once more.
- **C-2, a test says that it is a browser.** `onServer()` of `server.ts` is the one question that `resource`, groups,
  `keyed`, `persisted` and hydration ask, and `testAsBrowser()` sets a mark that it reads. The mark is on `globalThis`, as
  `Symbol.for('re-runes.browser')`: a test may have two copies of core, and getby reads it too. Its entry imports
  nothing of the runtime, since `SERVER` is read when `guard.ts` loads. It throws in production, and values that need a
  real `window` do not follow it.
- **`persisted`, `tabs: false` (Phase 13, 3).** No `storage` event is heard, and storage is not read again when a reader
  comes. A second instance made later takes the text of one that is alive in the page, not what storage holds by then, or
  one page would show two values. But where storage has nothing any more, it was cleared, as on a sign-out, and the
  second one starts from `initial`: one that is alive may only wait to be collected. `flush()` writes only what waits: a value equal to `initial` with nothing stored stays
  unwritten (U-8), since writing it would pin a default that the app may change.
- **The guard of a `v-for` reads the imports of the built module (R-3),** of our files and of packages in the server
  bundle, and covers `renderList` from `vue` beside `ssrRenderList`: most packages ship templates compiled for a browser.
  The imports are found in the syntax tree, since a text that holds such an import is not one. Vue's `isReactive` keeps
  its answer: changing it for guarded arrays would change what other code sees.
- **An imported object with a method stays a stand-in (D-19, dropped).** Looked at: give the object itself first, and the
  stand-in once one of its methods has read state. Nothing tells that in time. The method of the object itself is not
  recorded, so a render would show what it gave, and React Compiler keep that, until something notices a read that nobody
  follows, on every read in every render; the component would then render twice as it mounts, and the identity that this
  is about would change under it. Telling it from the source (`NODES` only passed on) misses a hook of a library that
  calls the method while rendering, and that is silent. The limit is in `docs/limits.md`.
- **`useFactory(create, [values])` (Phase 13, 1)** is `useMemo` with the instance kept beside it, since React may forget
  what `useMemo` holds and this has state in it. Nothing is set while rendering: a render that is thrown away leaves an
  instance whose effects never start and whose resources nobody reads. Values that are new objects each time make a new
  instance each time, which with a resource is a loop of requests: development says so after 10 renders in a row.
- **`useKeepPrevious` is a hook, and no option of `keyed`.** What was shown before belongs to a place on the screen. A
  family has many readers, and a component may read many keys of it, in an order that changes, so neither can say which
  key was before. `initial` is not an answer there, though it is for `staleTime`. A first request that failed shows its
  error and drops nothing: the old answer would stand for a key that it is not of. Vue and Angular need none, as one
  resource follows a prop there.
- **`@re-runes/react/node` (Phase 13, 4)** is a loader and no public `transform`, whose options and result would be frozen
  while the scan of imports, which a caller also needs, would not be there. It uses `registerHooks` of Node 22.15, which
  is synchronous and covers `require`; the older `register` runs in a thread of its own and is deprecated. The scan is
  written once, as generators that are run with or without waiting (`waited` and `atOnce` in `follow.ts`).
  It sees the source before types are stripped, and keeps lines. With tsx it comes first, so that it reads what was written.
- **`keys()` and `delete(key)` of a family (Phase 13, 5).** `delete` empties the resource first, and what leaves the family
  is kept as a weak reference, as what `max` drops: a component that has it still gets it back, empty, so a key never has
  two. One that is read cannot leave, or its readers and the next one would have two, so it only asks anew. `keys()` and
  `values()` are not followed: a family is for asking by key, and a list of keys that renders belongs in `$state`.
- **No family of plain state, and no selector.** The need was a component that renders for one part of a shared record.
  A record in `$state` is followed by part, also through a computed key (U-5), and `$derived` in the component is the
  selector. A family of state would never know when one may go.
- **What a review of Phase 13 changed.** A member that `max` drops is cleared as it goes: a weak reference could bring it
  back with the answers of a user who has signed out since, which no `values()` reached. `useKeepPrevious` hears
  each `clear()` of the resource that it shows an answer of and of the one that waits (`_onClear`: to read the former
  would follow it, and ask for it), but not what `max` empties, and asks whether there is an entry that is
  not `initial`, since an answer may be equal to it. The files of a webpack or Rspack build share no `Looks`: the
  resolver notes what it looked for on the module that asked, so only the first importer would be built again. A
  lookup that found nothing is not kept either.

## Build integration

Neither a Babel plugin nor an SWC plugin:

- A Babel config makes setup harder and has historically switched Next.js from SWC to Babel for the whole project.
- SWC Wasm plugins are tied to specific `swc_core` versions, so Next.js upgrades break them.

Instead the transform is plain JavaScript inside the package (Babel's parser, traverse and generator used internally; oxc only if speed becomes a problem), plugged in through the bundler:

```js
// next.config.mjs
import { withReRunes } from '@re-runes/react/next';
export default withReRunes({ /* existing config */ });
```

- `withReRunes` adds a webpack loader with `enforce: 'pre'` and a Turbopack rule (`turbopack.rules`) for `.js/.jsx/.ts/.tsx/.mjs/.mts`, the same pattern `@next/mdx` uses.
- `@re-runes/react/vite`, `/rollup`, `/esbuild`, `/webpack` and `/rspack` come from one codebase via `unplugin`.
- Source maps are emitted, so errors point to the original code (one exception under "Decisions from M4").

### React Compiler

Our transform must run **before** React Compiler, so React Compiler only sees ordinary hook calls. Verified in M4 with webpack and with Turbopack:

- Loader order: our output reaches React Compiler, not the other way round.
- React Compiler accepts the generated code (no bail-outs).
- Memoized children update when state changes (snapshot references change).

The prototype runs with React Compiler on from day one.

## Next.js

- **Client Components:** full support. `useSyncExternalStore` with `getServerSnapshot` makes server-rendered HTML match the first client render.
- **Server Components:** `package.json` exports a separate build of `@re-runes/react/internal` under the `react-server` condition. There `$state` is a plain value, `$derived` is computed once, and `$effect` does nothing. Shared code imports safely on both sides.
- **Request leaks:** module-level state lives once per server process, shared by all requests. In v1, writing to module-level state during server rendering throws, in production too ("Decisions from M7"). For state of one request there is `createContextStore(factory)`, which returns `[Provider, useStore]`: each provider makes its own store, and each user of the hook subscribes itself, as with `useFactory`. Server Components use React `cache()`.
- **Server to client:** pass plain data as props and start client state from it (`let user = $state(props.user)`). Use `$state.snapshot` to send state the other way, e.g. to a Server Action.

## TypeScript

Runes are typed as identity functions, so code type-checks without the transform:

```ts
declare function $state<T>(value: T): T;
declare function $derived<T>(value: T): T;
```

`let count = $state(0)` is a `number`, `cart` keeps its object type. No editor plugin needed.

## Package layout

- `@re-runes/react`: rune declarations and `useFactory`, with a `react-server` build
- `@re-runes/react/internal`: runtime used by generated code, with a `react-server` build
- `@re-runes/react/next`: `withReRunes`
- `@re-runes/react/next/navigation`: `useSearchParam`, for Client Components
- `@re-runes/react/vite` (and other bundlers): unplugin entries
- Peer dependency: `react ^19`

### Two copies of a package (M36)

The runtime keeps its state in module variables, so an ESM build and a CommonJS build of the same package in one process are two runtimes, and a signal made through one is not seen through the other. ESM-only exports and a `Symbol.for` registry of the singletons were left out: the first would break users of `require`, and the second would slow every read. Instead each build puts its version and format in at build time (`tsup.config.ts`) and registers on `globalThis` under `Symbol.for('re-runes.copies')`; in development, a copy that differs in version or format from one already there warns, once per pair (`packages/core/src/copies.ts`). Copies with the same version and format are not reported, because Next.js loads a package once for Server Components and once for the rest, on purpose; a duplicate install of one version goes unreported for the same reason. The shape of the registry is shared by all versions, so a later one must use a new key for another shape.

### Repo layout (M21, 2026-12-12)

The repository is an npm workspace. Every package is public and shares one version (a changesets `fixed` group).

- `packages/core`, `@re-runes/core`: what knows no framework. The signal graph, the proxies for `$state`, effects and their owners, the request guard, and the reactive built-ins (`reactivity`, `reactivity/window`, `devtools`). Its entry `.` is for the framework packages and has no promise of stability. It does not import React or any other framework: a framework package tells it what it needs to know (`setHydrating`, `setHydratingCheck`, `setRenderCheck`, `setWriteRenderCheck`, `setServerRenderCheck`).
- `packages/react`, `@re-runes/react`: the transform, the React runtime, the bundler plugins, Next.js, TanStack Query and the ESLint plugin. Depends on core and keeps its `exports` map: `./reactivity`, `./reactivity/window` and `./devtools` pass core's entries on.
- `examples/`, `docs/`, `scripts/`: at the root. The docs describe React until a second framework has its own.

**The request check.** On the server, shared state may not change while a request renders (see "Next.js", request leaks). Core cannot ask React's `cache()` whether a request is rendering, so `packages/react/src/react/request.ts` does, and each React entry that can create state calls `serverRenderCheck()` at the top of its module. Those entries are listed in `sideEffects` in `package.json`: a bundler that skips a module that only passes names on would otherwise skip the call. `test/bundlers/leak-guard.test.ts` builds a Server Component app with a bundler that does so, and checks that the list matches the entries that call it.

**Both `effect`s.** The graph's `effect` runs a function when what it reads changes. The one that belongs to an owner (`effect` in core's index) is disposed with it. Core's index exports the second as `effect` and the first as `graphEffect`.

## Invariants

What the audit of 0.7.0 found (AUDIT.md) clustered in a few places where a passing suite and a clean type check say little: concurrent React, the server, hydration, cleanup, memory and the compiler's syntax cases. These are the rules that would have prevented most of it. Check the ones that apply before a change in that area, and add the test the rule names.

1. **Render mode belongs to one render, not to the module.** A component that suspends, throws, is thrown away or is time-sliced leaves `rendering`, `session` and `hydrating` as it found them. Nothing may rely on a microtask or on `useInsertionEffect` to end a render: the server never runs the second, and a time slice runs the first between two components. Tests: `runes/hostile.test.tsx`, `suspense.test.tsx`, `render-mode.test.tsx`, `hydration.test.tsx`.
2. **A render commits nothing.** What a render stages (`kept`, `pending`, `calls`, subscriptions) is applied at commit and dropped if the render is thrown away. A transition that React abandons must leave no subscription and no restarted effect. Test: `concurrency.test.tsx`.
3. **Subscribe at commit, unsubscribe at unmount, and be right under StrictMode and with two roots.** After an unmount nothing renders on a write. Test: the StrictMode and two-roots rows of the hostile matrix.
4. **No browser global before an `onServer()` check, and no subscription on the server.** `window`, `localStorage` and `document` are reached only behind the guard, in `start` callbacks and in `reload()` as well. Tests: `ssr-guard.test.tsx`, `server.test.ts`, core `persisted.test.ts`.
5. **Hydration is per root, not per process.** A second root, or a streamed `<Suspense>` boundary, that hydrates against a value that already has subscribers must still leave its server fallback; the first subscriber is not the only moment that matters. Tests: the hydration rows of the hostile matrix, core `subscriber.test.ts`.
6. **Cleanup finishes, then reports.** A dispose path runs every step, collects the errors and throws the first at the end. Anything that opens something (`console.group`, a depth counter, a render flag, a batch) closes it in `finally`.
7. **A write inside an effect counts for every effect around it.** `wrote` goes up to the outer effect, or `CYCLE_LIMIT` can be bypassed by a child.
8. **Nothing retains what it does not need.** A proxy's links to its parents must not keep an abandoned graph alive, and per-key signals are dropped when the key goes or the last watcher leaves. Tests: the `--expose-gc` tests in core `proxy.test.ts`; a new link or cache gets one.
9. **Module state has a story for two copies.** Every new module-level singleton is covered by the copies warning ("Two copies of a package") or says why it does not need to be.
10. **Every syntax a user can write around a rune has a fixture.** Type wrappers (`!`, `as`, `satisfies`, `<T>`), `import type`, `export type`, parameter properties, accessor pairs, `BigInt` updates. Each compiles under React Compiler with `panicThreshold: 'all_errors'`, and a bug found in `packages/react/src/transform` is checked in `packages/transform` too.
11. **A fix starts with a test that fails.** A finding with a test that passes before the change is dropped, and the commit says so. A batch of fixes is checked as hard as the code it fixes: M30 needed a regression fix (`b55a2d5`).

### The hostile matrix

`packages/react/test/react/runes/hostile.test.tsx` crosses every way a component can follow state (`KINDS`: module state, a module `$derived`, a component `$derived`, an `$effect`, an object with getters in a field of a class, a member of a family, a function called with an argument) with every situation that has broken one: StrictMode, an argument that changes under it, a write inside `startTransition` with a reader that mounts in it, a boundary that suspended on mount, an error boundary showing its fallback, two roots, a write between time slices, a transition whose own render causes a write, and a second root hydrating. Each ends with the same three checks: all readers agree with the state, nothing renders after unmount, and state can be written again. It runs with and without React Compiler. A new kind of reader goes in `KINDS` and `shows`, and a new situation is one more `test` in the `describe.each`; both are cheap, and every other row then covers the new one.

A write made while a boundary is suspended on an update is not in the matrix: in jsdom, under `act`, plain `useSyncExternalStore` readers never reveal the boundary after it resolves either, with or without runes (checked with a probe when the matrix was written). So the suspended row suspends on mount and writes after the boundary resolves. Revisit it with a browser test if that ever matters.

## Prior art

What to take from other libraries, and when. We take ideas and tests, not dependencies: the signal graph and the proxy are built to work together.

| Source | What to take | When |
|---|---|---|
| Svelte 5 runtime | Port its runes tests as conformance tests; each one we can't pass is a bug or a documented difference. Ownership of deriveds and nested effects. | M1 hardening, M5 |
| Preact Signals (`@preact/signals-react`) | `useSignals()` with `try/finally` (our candidate 1), and its fallback that closes a scope at the next call or in a microtask (candidate 2). Its early version hooked into React internals and broke with React updates; avoid that. Port the `signals-core` tests. | Before M2; M1 hardening |
| MobX (`mobx-react-lite`) | How `observer` ends tracking, and how it behaves with React Compiler (reportedly misses updates when the compiler memoizes reads of mutable state; check the issue tracker). Edge cases: writes inside reactions, `keepAlive`, actions. Decorators as prior art for `$state` in class fields. | Before M2; M6 |
| Valtio | Snapshots during render (already adopted). `proxy-compare` read tracking (our candidate 3). Its async-batching bug with controlled inputs: test a controlled `<input>`. Pitfall docs for the "coming from Valtio" guide. `ref()` only if users ask. | M2, M5, M9 |
| Vue (`@vue/reactivity`) | `effectScope` for `$effect.root` and the component scope. `markRaw` / `toRaw` / `shallowReactive` as reference for `$state.raw` and opting out. | M5 |
| alien-signals | Faster push-pull algorithm (used by Vue 3.6). Its tests as another conformance set. Only if `graph.ts` becomes a bottleneck. | When profiling says so |
| TC39 Signals proposal (`signal-polyfill`) | Keep `graph.ts` semantics close to `State`, `Computed`, watchers and `untrack`, so native signals can replace it later. | Ongoing |
| Zustand, Jotai | Their Next.js per-request store pattern (store created in a provider, never at module level). | Done: `createContextStore` |
| Immer | Auto-freeze, `current()` / `original()`, and its error messages, as reference for frozen snapshots and their dev errors. | M5, M9 |
| Legend-State | Proxies plus fine-grained React plus an optional Babel plugin: read its notes on React Compiler and `use$`. | Before M2 |
| Solid stores | `reconcile`: merge new data into existing state, keeping unchanged references. A possible later `$state` helper. | Phase 3 |

Not useful: Redux/RTK (different model; only Immer applies), Recoil (abandoned), Nanostores and TanStack Store (nothing we lack; `watched`/`unwatched` already covers `onMount`).

## Plan

See [ROADMAP.md](ROADMAP.md).
