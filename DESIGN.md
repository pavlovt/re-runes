# re-runes — design

Svelte 5 runes for React. Write `let count = $state(0); count++` and get a React component that re-renders.

Status: design, nothing built yet (2026-12-07).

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
import { useRuneScope, useStateRune, useDerivedRune, useEffectRune } from 're-runes/internal';

export function Counter() {
  const $$scope = useRuneScope();
  const count = useStateRune($$scope, 0);
  const double = useDerivedRune($$scope, () => count.get() * 2);

  useEffectRune(() => {
    document.title = `Count: ${count.get()}`;
  });

  return <button onClick={() => count.set(count.get() + 1)}>{count.get()} / {double.get()}</button>;
}
```

Rules:

- In a component (a capitalized function, or a function that calls hooks): each rune becomes one hook, called unconditionally at the top level. A rune inside a condition or loop is a compile error, matching React's hook rules.
- In a module (outside any function): `$state` becomes a module-level signal or proxy, `$derived` a module-level computed, `$effect` must be `$effect.root`.
- Reads of a `$state`/`$derived` variable become `.get()`. Assignments and update operators (`=`, `+=`, `++`) become `.set()`.
- Object and array state is a proxy, so `cart.items.push(x)` needs no rewriting.

### Runtime

- **Signals:** a small push-pull signal graph (signals, computeds, effects), like Svelte's or Preact's. Proxies create one signal per property on demand.
- **Re-rendering:** `useRuneScope()` tracks which signals the component reads while rendering and subscribes to them through `useSyncExternalStore`. Any change bumps a version number and React re-renders the component.
- **Snapshots during render:** while a component renders, reading proxy state returns immutable, structurally shared snapshots (Valtio's pattern). A changed object gets a new reference, an unchanged one keeps its reference. Outside render (event handlers, effects), reads return the live proxy, so mutation works. This is what keeps React Compiler and `React.memo` correct.

Open problem, to be settled by the prototype: **how the scope knows rendering has ended.** Reads of module state imported from another file can't be found at compile time, so tracking has to be at runtime, through an "active scope" that proxies report reads to. Candidates:

1. The transform wraps the component body in `try { ... } finally { $$scope.end() }`. Simple, but React Compiler may not compile functions containing `try/finally`.
2. The scope ends lazily: the next `useRuneScope()` call, or a microtask, closes the previous scope. Concurrent rendering and Suspense make this tricky.
3. Read-tracking proxies per component, as in Valtio's `useSnapshot`: no global active scope, but the transform must route module reads through the component's tracker.

A known difference from Svelte that comes from the snapshot rule: `const items = cart.items` in render, then `items.push(x)` in a handler, mutates a frozen snapshot. The runtime throws a dev error naming the fix (write through `cart.items`).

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
