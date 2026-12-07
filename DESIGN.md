# re-runes — design

Svelte 5 runes for React. Write `let count = $state(0); count++` and get a React component that re-renders.

Status: signal core and React runtime built (M0–M2); the transform is next (2026-12-07).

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
import { $state, $derived, $effect } from 're-runes';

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
// cart.ts — shared state, no component needed
import { $state, $derived } from 're-runes';

export const cart = $state({ items: [] as Item[] });
export const total = $derived.by(() => cart.items.reduce((s, i) => s + i.price, 0));
```

```tsx
// CartButton.tsx
import { cart } from './cart';

export function CartButton({ item }: { item: Item }) {
  return <button onClick={() => cart.items.push(item)}>Add ({cart.items.length})</button>;
}
```

Runes are imported from `re-runes`, not globals as in Svelte. The import tells the compiler which files to transform and gives TypeScript real types.

## Runes

| Rune | Version | Notes |
|---|---|---|
| `$state(v)` | v1 | Deeply reactive. Objects and arrays become proxies. Primitives are reassigned with `=`, `++` and so on. |
| `$state.raw(v)` | v1 | Not deep: only reassignment triggers updates. For large data you replace instead of mutate. |
| `$state.snapshot(v)` | v1 | Plain, serializable copy. For APIs, Server Actions and `console.log`. |
| `$derived(expr)` / `$derived.by(fn)` | v1 | Dependencies tracked automatically, no deps array. Lazy and cached. |
| `$effect(fn)` | v1 | Runs after commit (via `useEffect`). Re-runs only when state it read changes. Returning a function gives cleanup. |
| `$effect.pre(fn)` | v1 | Same, before paint (via `useLayoutEffect`). |
| `$effect.root(fn)` | v1 | Effect outside a component (e.g. in a module). Returns a dispose function. |
| `$effect.tracking()` | later | |
| `$inspect` | later | Dev-only logging |
| `$state` in class fields | later | Svelte supports `class Todo { done = $state(false) }` |
| `$props`, `$bindable`, `$host` | no | See non-goals |

### Why `$derived` and `$effect` instead of `useMemo` and `useEffect`

- No dependency arrays, so no stale or missing deps and no exhaustive-deps lint rule.
- Effects read current values, so no stale closures.
- Both work in shared modules, where React hooks can't be used.

The docs should repeat Svelte's warning: use `$derived` for values computed from state, not an `$effect` that writes to state.

### Known limits (same as Svelte)

- A reassigned primitive can't be exported from a module (`export let count = $state(0)` is a compile error): importers would get a copy. Export an object, or a getter function.
- Destructuring copies the value: `let { x } = obj` is not reactive.

## How it works

Two parts: a compile-time transform and a small runtime.

### Transform

Runs only on files that import from `re-runes` (a fast text check skips all others). Sketch of the output for `Counter` above:

```tsx
import { withRunes, useRuneScope, useStateRune, useDerivedRune, useEffectRune } from 're-runes/internal';

function Counter$() {
  const $$scope = useRuneScope();
  const count = useStateRune($$scope, 0);
  const double = useDerivedRune($$scope, () => count.get() * 2);

  useEffectRune(() => {
    document.title = `Count: ${count.get()}`;
  });

  return <button onClick={() => count.set(count.get() + 1)}>{count.get()} / {double.get()}</button>;
}
export const Counter = withRunes(Counter$);
```

Rules:

- A component or custom hook that uses runes is hoisted to a top-level `Name$` function and exported through `withRunes` (see "Knowing when rendering has ended"). It must be a separate function: React Compiler silently skips a function written inside the `withRunes(...)` call.
- State declared outside the component reaches it through a hook, `useModuleRune($$scope, cart)`, and is read with `.get()`.
- In a component (a capitalized function, or a function that calls hooks): each rune becomes one hook, called unconditionally at the top level. A rune inside a condition or loop is a compile error, matching React's hook rules.
- In a module (outside any function): `$state` becomes a module-level signal or proxy, `$derived` a module-level computed, `$effect` must be `$effect.root`.
- Reads of a `$state`/`$derived` variable become `.get()`. Assignments and update operators (`=`, `+=`, `++`) become `.set()`.
- Object and array state is a proxy, so `cart.items.push(x)` needs no rewriting.

### Runtime

- **Signals:** a small push-pull signal graph (signals, computeds, effects), like Svelte's or Preact's. Proxies create one signal per property on demand.
- **Re-rendering:** each rune hook records its source, and the version it saw, in the component's scope. One `useSyncExternalStore` per scope subscribes to what the last committed render recorded. Nothing subscribes during render, so a render that suspends, throws or is discarded leaks nothing.
- **Snapshots during render:** while a component renders, reading state returns immutable, structurally shared snapshots (Valtio's pattern). A changed object gets a new reference, an unchanged one keeps its reference. Outside render (event handlers, effects), reads return the live proxy, so mutation works (exceptions under "Known limits"). This is what keeps React Compiler and `React.memo` correct.
- **`$derived` and effects always read live state,** even when first run during a render, because what they keep is used later. A `$derived` in a component keeps two computeds: a frozen one for render and a live one for handlers.

A known difference from Svelte that comes from the snapshot rule: `const items = cart.items` in render, then `items.push(x)` in a handler, mutates a frozen snapshot. The runtime throws a dev error naming the fix (write through `cart.items`).

### Decisions from the M2 prototype

Verified with React 19.3 and `babel-plugin-react-compiler` 1.0.

**What React Compiler forces:**

- It caches `x.get()` on the identity of `x`. So hooks return a handle that is replaced exactly when its value changes.
- It treats module-level bindings as constants: `{cart.items.length}` is computed once and never again. So module state goes through `useModuleRune`.
- Tracking cannot rely on reads happening, since cached blocks skip them. So the hooks themselves record dependencies, and there is no global "active scope" for tracking.

**Knowing when rendering has ended.** A flag is still needed to decide whether a read returns a snapshot. `useRuneScope` sets it. It is cleared by the first of: the commit (`useInsertionEffect`), a throw or suspension (`withRunes`), or the next microtask.

- `try/finally` around the component body was rejected: React Compiler fails with `Handle TryStatement without a catch clause`, and `try/catch` fails on any ternary, `&&` or `?.`.
- So the `catch` lives in a runtime wrapper, `withRunes`, outside the compiled function. Without it, when a component with runes itself throws or suspends, a fallback that changes state in a layout effect gets the snapshot error (tested). The wrapper cannot help when something below that component throws or suspends (see "Known limits").
- Ending render mode as soon as the component function returns was rejected: a render prop run later by a child would get live objects, and a `memo` grandchild would go stale silently.
- Reading React's private dispatcher would be exact, but it is the kind of internal hook that broke Preact Signals (see "Prior art").
- Cost of the wrapper: `function Counter` becomes a `const`, so it can't be used above its declaration, for example across a circular import.

**Known limits:**

- A render prop run by a component without runes, when that component re-renders on its own (or after React has yielded between time slices), gets live state instead of a snapshot. The screen stays correct, but a mutation during that render is not caught.
- Render mode stays on until the next microtask when a component with runes renders but neither commits nor throws itself: a child without runes inside it suspends or throws (`React.lazy`, a library component), or React bails out of a render. A mutation in that window, such as in a Suspense fallback's layout effect, gets the snapshot error (a `TypeError` in production). Not reading render mode in the proxy would fix this for code without runes, but then a helper that reads module state during render would hand live objects to `memo` children, which would go stale silently; a loud error is better.
- A component re-renders for state it declares but reads only in handlers.
- State held inside a `Map`, a class instance or a `$state.raw` array is not frozen or tracked.
- Subscription is per state root: any change inside `cart` re-renders every component that uses `cart`. `memo` children still skip unchanged parts.
- Without React Compiler, a `$derived` in a component is recomputed on every render.
- `cart.items.indexOf(item)` returns -1 when `item` is a snapshot from render.
- Writes during render are not blocked.
- In development, `structuredClone` of a value read during render throws; use `$state.snapshot`.

**What others do** (from their docs and issues, not tested here):

- Preact's [`useSignals`](https://github.com/preactjs/signals/blob/main/packages/react/runtime/src/index.ts) uses `try/finally` when transformed, and otherwise closes the scope lazily, as we do. [Its transform with React Compiler](https://github.com/preactjs/signals/issues/652) is reported not to update.
- [MobX `observer`](https://mobx.js.org/react-compiler.html) does not work with React Compiler.
- [Legend-State](https://legendapp.com/open-source/state/v3/react/react-api/) tells compiler users to read state through a hook, which is our approach.
- React before 19.3 can resubscribe a store without reading it ([mobx#4608](https://github.com/mobxjs/mobx/issues/4608)), so the store checks for missed writes when it subscribes.

**Open for M3:**

- `CartButton.tsx` above imports nothing from `re-runes`, so the text check would skip it and it would never update.
- The transform can't tell which imports are reactive. Under React Compiler an imported getter such as `getCount()` is likely cached like any module read, so "export a getter function" under "Known limits" needs another answer.
- An importer of `export const total = $derived...` cannot know to call `.get()` (Svelte forbids exporting a derived).
- A custom hook that returns an object with `get` accessors makes React Compiler give up.

## Build integration

Neither a Babel plugin nor an SWC plugin:

- A Babel config makes setup harder and has historically switched Next.js from SWC to Babel for the whole project.
- SWC Wasm plugins are tied to specific `swc_core` versions, so Next.js upgrades break them.

Instead the transform is plain JavaScript inside the package (parser to be chosen: oxc for speed, or Babel's parser used internally), plugged in through the bundler:

```js
// next.config.mjs
import { withReRunes } from 're-runes/next';
export default withReRunes({ /* existing config */ });
```

- `withReRunes` adds a webpack loader with `enforce: 'pre'` and a Turbopack rule (`turbopack.rules`) for `.js/.jsx/.ts/.tsx/.mjs`, the same pattern `@next/mdx` uses.
- `re-runes/vite` and plugins for other bundlers come from one codebase via `unplugin`.
- Source maps are emitted, so errors point to the original code.

### React Compiler

Our transform must run **before** React Compiler, so React Compiler only sees ordinary hook calls. To verify in the prototype with webpack and with Turbopack:

- Loader order: our output reaches React Compiler, not the other way round.
- React Compiler accepts the generated code (no bail-outs).
- Memoized children update when state changes (snapshot references change).

The prototype runs with React Compiler on from day one.

## Next.js

- **Client Components:** full support. `useSyncExternalStore` with `getServerSnapshot` makes server-rendered HTML match the first client render.
- **Server Components:** `package.json` exports a separate build under the `react-server` condition. There `$state` is a plain value, `$derived` is computed once, and `$effect` does nothing. Shared code imports safely on both sides.
- **Request leaks:** module-level state lives once per server process, shared by all requests. In v1, writing to module-level state during server rendering throws in dev and logs a warning in production. Per-request stores (a provider or React `cache()`) are deferred until users ask for them.
- **Server to client:** pass plain data as props and start client state from it (`let user = $state(props.user)`). Use `$state.snapshot` to send state the other way, e.g. to a Server Action.

## TypeScript

Runes are typed as identity functions, so code type-checks without the transform:

```ts
declare function $state<T>(value: T): T;
declare function $derived<T>(value: T): T;
```

`let count = $state(0)` is a `number`, `cart` keeps its object type. No editor plugin needed.

## Package layout

- `re-runes`: rune declarations (and the `react-server` build)
- `re-runes/internal`: runtime used by generated code
- `re-runes/next`: `withReRunes`
- `re-runes/vite` (and other bundlers): unplugin entries
- Peer dependency: `react ^19`

## Prior art

What to take from other libraries, and when. We take ideas and tests, not dependencies: the signal graph and the proxy are built to work together.

| Source | What to take | When |
|---|---|---|
| Svelte 5 runtime | Port its runes tests as conformance tests; each one we can't pass is a bug or a documented difference. Ownership of deriveds and nested effects. | M1 hardening, M5 |
| Preact Signals (`@preact/signals-react`) | `useSignals()` with `try/finally` (our candidate 1), and its fallback that closes a scope at the next call or in a microtask (candidate 2). Its early version hooked into React internals and broke with React updates; avoid that. Port the `signals-core` tests. | Before M2; M1 hardening |
| MobX (`mobx-react-lite`) | How `observer` ends tracking, and how it behaves with React Compiler (reportedly misses updates when the compiler memoizes reads of mutable state; check the issue tracker). Edge cases: writes inside reactions, `keepAlive`, actions. Decorators as prior art for `$state` in class fields. | Before M2; Phase 3 |
| Valtio | Snapshots during render (already adopted). `proxy-compare` read tracking (our candidate 3). Its async-batching bug with controlled inputs: test a controlled `<input>`. Pitfall docs for the "coming from Valtio" guide. `ref()` only if users ask. | M2, M5, M8 |
| Vue (`@vue/reactivity`) | `effectScope` for `$effect.root` and the component scope. `markRaw` / `toRaw` / `shallowReactive` as reference for `$state.raw` and opting out. | M5 |
| alien-signals | Faster push-pull algorithm (used by Vue 3.6). Its tests as another conformance set. Only if `graph.ts` becomes a bottleneck. | When profiling says so |
| TC39 Signals proposal (`signal-polyfill`) | Keep `graph.ts` semantics close to `State`, `Computed`, watchers and `untrack`, so native signals can replace it later. | Ongoing |
| Zustand, Jotai | Their Next.js per-request store pattern (store created in a provider, never at module level) for when we add per-request state. | When users ask |
| Immer | Auto-freeze, `current()` / `original()`, and its error messages, as reference for frozen snapshots and their dev errors. | M5, M8 |
| Legend-State | Proxies plus fine-grained React plus an optional Babel plugin: read its notes on React Compiler and `use$`. | Before M2 |
| Solid stores | `reconcile`: merge new data into existing state, keeping unchanged references. A possible later `$state` helper. | Phase 3 |

Not useful: Redux/RTK (different model; only Immer applies), Recoil (abandoned), Nanostores and TanStack Store (nothing we lack; `watched`/`unwatched` already covers `onMount`).

## Plan

See [ROADMAP.md](ROADMAP.md).
