# Technical Audit & Improvement Report: `@re-runes/core` & `@re-runes/react`

> Audited on 2026-12-12 against `@re-runes/core@0.7.0` and `@re-runes/react@0.7.0`.
>
> **Closed.** Each finding was checked against the code and fixed or dropped in 0.7.1 to 0.7.10 (milestones M27 to M37, see [AUDIT-PLAN.md](AUDIT-PLAN.md) and the roadmap). This file is kept as a record: it does not describe the current code. The later audit is [AUDIT-2026-12-18.md](AUDIT-2026-12-18.md).

## 1. Executive Summary

### Automated Baseline
- **Typecheck (`tsc --noEmit`):** Passing (0 errors) across both packages.
- **Build (`tsup`):** Passing cleanly. Core ESM main chunk is ~30.6 KB (+ 17.4 KB `reactivity`); React ESM runtime chunk is ~20.1 KB (+ 74.3 KB transform chunk).
- **Tests (`vitest`):** Passing (`@re-runes/react`: 125 files / 1,277 tests; `@re-runes/core`: all unit + conformance suites pass). Note: `@re-runes/core`'s property-based oracle suite ([vitest.oracle.config.ts](../packages/core/vitest.oracle.config.ts)) is not run by default `npm test`.

### Notable Strengths (Preserve These)
1. **Glitch-free push-pull signal core** ([graph.ts](../packages/core/src/graph.ts)): Epoch-deduplicated push invalidation + ordered lazy pull with error caching and cycle recovery, backed by `@tanstack/oracles` + `fast-check` property tests.
2. **Snapshot vs. live-proxy separation with structural sharing** ([proxy.ts](../packages/core/src/proxy.ts), [react/runes.ts](../packages/react/src/react/runes.ts)): Render reads see frozen, structurally shared snapshots (preserving `React.memo` and React Compiler memoization) while event handlers and effects operate on live proxies; `stateOf()` seamlessly maps frozen items back to live state for `indexOf`/`Map`/`Set`.
3. **React Compiler & Fast Refresh compatibility**: Hoisting components to `Name$` behind `withRunes` and lowering object accessors to `$$accessors` keeps every transform fixture compiling under `babel-plugin-react-compiler` with `panicThreshold: 'all_errors'`.
4. **Zero-hook RSC parity & bundler leak guards** ([internal.server.ts](../packages/react/src/internal.server.ts), [leak-guard.test.ts](../packages/react/test/bundlers/leak-guard.test.ts)): Clean `react-server` entry points and cross-bundler `Files` abstraction ([follow.ts](../packages/react/src/follow.ts)).

### Top 5 Systemic Risks
1. **React 19 Concurrent Rendering correctness (`P0`):** `useSyncExternalStore` skips pre-commit tearing checks on update renders, and flat global `rendering`/`session`/`hydrating` flags corrupt on Suspense/throw, child cleanups, time-slicing, and SSR.
2. **Memory & performance leaks in long-lived apps (`P1`):** Strong upward references in `Meta.parents`/`Meta.up` leak abandoned parent graphs; `screenLeft`/`screenTop` run an unconditional 60–120fps update loop; `Keys<K>` and `meta.props` retain deleted/missing keys forever.
3. **AST Transform monolith & edge-case fragility (`P1`):** [transform/index.ts](../packages/react/src/transform/index.ts) is a 2,273-line single file with duplicated/drifting logic against `packages/transform`, and concrete bugs around TS type wrappers, `import type`/`export type`, `on*` render props, `BigInt` `n++`, and class parameter properties.
4. **Multi-root / streaming SSR & server boundaries (`P1`):** `ReactiveValue`/`Persisted` stay permanently stuck on fallback in streamed `<Suspense>` or multi-root hydration, crash if watched on the server, and `next.ts`/`useSearchParam` have Next 15.0–15.2 and consecutive-update bugs.
5. **Dual-package ESM/CJS singleton hazard (`P1`):** Both packages ship `.js` + `.cjs` with module-level singletons (`activeObserver`, `rendering`, `outside`, `handles`) and no `Symbol.for` global registry protection.

---

## 2. Critical & High-Severity Weak Points (`P0` – `P1`)

### P0 — Critical

#### 1. Concurrent Update Tearing in `useSyncExternalStore`
- **Where:** [packages/react/src/react/runes.ts](../packages/react/src/react/runes.ts#L229-L235), [L260-L267](../packages/react/src/react/runes.ts#L260-L267)
- **Problem:** `store.getSnapshot` is a single stable arrow function passed to `useSyncExternalStore` *before* `store.pending = scope.seen`. In React 19's `updateSyncExternalStore`, `pushStoreConsistencyCheck` is only registered if `getSnapshot` identity changed, the snapshot value changed during render, or `subscribe` changed. When a mounted component updates inside `startTransition` and *newly* reads a signal `B` not yet in `this.committed`, `getSnapshot()` returns the unchanged `this.version`, React skips the pre-commit consistency check, and if `B` mutates during a yield, React commits a torn tree before `useLayoutEffect` (`store.commit`) can catch up.
- **Fix:** Pass a fresh per-render snapshot reader `() => store.getSnapshot()` (changing `getSnapshot` identity forces React's pre-commit consistency check on concurrent lanes without re-triggering `subscribe`, whose effect depends only on `[subscribe]`).

#### 2. Flat Global `rendering` / `session` / `hydrating` Flags Corrupt Across Suspend, Child Cleanups, Time-Slicing & SSR
- **Where:** [packages/react/src/react/runes.ts](../packages/react/src/react/runes.ts#L66-L88), [L146-L157](../packages/react/src/react/runes.ts#L146-L157), [L238-L241](../packages/react/src/react/runes.ts#L238-L241), [L261-L268](../packages/react/src/react/runes.ts#L261-L268); [packages/core/src/hydration.ts](../packages/core/src/hydration.ts#L5-L14)
- **Problem:** Because `rendering`, `session`, and `hydrating` are flat module-level booleans/objects:
  1. **Sibling after Suspend/Throw:** When a `withRunes` component suspends or throws inside `<Suspense>`, `catch` calls `endRender()`, flipping `rendering = false` and `hydrating = false` before React renders the fallback and sibling components—giving siblings live mutable proxies and causing hydration mismatches.
  2. **Child `useLayoutEffect` / `$effect.pre` cleanups:** React runs mutation-phase child deletion/layout cleanups *before* the parent's `useInsertionEffect(endRender)`, so cleanups execute with `rendering === true` and throw on state writes.
  3. **Time slicing:** `queueMicrotask` clears `rendering`/`hydrating`/`session` between concurrent slices, breaking plain children in Slice 2 and causing false `warnUnfollowed` warnings.
  4. **SSR:** `useInsertionEffect` never runs on the server, leaving `rendering === true` until the next microtask (breaking synchronous post-render code such as `onShellReady`).
- **Fix:** Maintain a proper depth/stack for nested `withRunes` calls, wrap `useFactory`/`useStore` with `try/catch`, avoid calling `setHydrating(true)` on the server, and where possible align render-phase detection with React's render lifecycle rather than relying solely on a microtask + `useInsertionEffect` pair.

---

### P1 — High: `@re-runes/core`

#### 3. Infinite Synchronous Loop Bypassing `CYCLE_LIMIT` via Child Effect
- **Where:** [packages/core/src/graph.ts](../packages/core/src/graph.ts#L308-L310), [L337-L339](../packages/core/src/graph.ts#L337-L339), [L382](../packages/core/src/graph.ts#L382)
- **Problem:** `EffectNode.run()` saves `runningEffect` to `outer` and overwrites it with `this`, without propagating `this.wrote` back to `outer`. If outer effect `e1` reads `s` and creates a child effect `e2` whose initial run writes `s`, `e1.wrote` stays `false` while `e2` is recreated fresh each cycle—hanging `flush()` forever past `CYCLE_LIMIT = 100`.
- **Fix:** In `EffectNode.run()`'s `finally` block (`L338`), propagate `if (outer && this.wrote) outer.wrote = true;`.

#### 4. Multi-Root / Streaming SSR Hydration Leaves `ReactiveValue` & `Persisted` Stuck on Fallback + Server `watch()` Crash
- **Where:** [packages/core/src/subscriber.ts](../packages/core/src/subscriber.ts#L38-L55), [packages/core/src/persisted.ts](../packages/core/src/persisted.ts#L68-L90), [L104-L115](../packages/core/src/persisted.ts#L104-L115), [packages/core/src/graph.ts](../packages/core/src/graph.ts#L69-L73)
- **Problem:**
  1. `#stood` is only cleared inside `WatchedSignal.watched()`, which runs exclusively on the `0 -> 1` subscriber transition. When a second root or streamed `<Suspense>` boundary hydrates against an already-subscribed `innerWidth`/`MediaQuery`/`SearchParam`/`Persisted`, `subs.size` is already `> 0`, so `watched()` never runs and the component stays stuck on `#fallback`.
  2. Both `ReactiveValue.current` and `Persisted.current` call `this.#state.watch()` *before* checking `onServer()`, crashing with `ReferenceError: window is not defined` if subscribed on the server. `Persisted.reload()` / `#storage()` also lack `onServer()` guards.
- **Fix:** Guard `start` callbacks and `reload()`/`#storage()` with `if (onServer()) return;`, and flush `#stood` whenever any subscriber attaches while `!onServer() && !isHydrating()` (not only on `0 -> 1`).

#### 5. `screenLeft` / `screenTop` Trigger an Unconditional 60–120fps Infinite Update Loop
- **Where:** [packages/core/src/window.ts](../packages/core/src/window.ts#L20-L26), [L36-L37](../packages/core/src/window.ts#L36-L37)
- **Problem:** `everyFrame` calls `update()` on every `requestAnimationFrame` unconditionally, bumping `meta.version` even when `window.screenLeft`/`window.screenTop` have not changed, forcing subscribed components and effects to re-render/re-run every frame forever.
- **Fix:** Cache the last value in `everyFrame` (or `ReactiveValue`) and only call `update()` when `!Object.is(next, previous)`.

#### 6. Parent/Root Cleanup Skipped When a Child Cleanup Throws
- **Where:** [packages/core/src/owner.ts](../packages/core/src/owner.ts#L59-L62), [L95-L98](../packages/core/src/owner.ts#L95-L98)
- **Problem:** If a child effect's cleanup throws inside `group.dispose()`, the outer effect's `cleanup()` (in `owned`) or root's `last()` (in `effectRoot`) is skipped completely, leaking timers/listeners.
- **Fix:** Run both `group.dispose()` and outer `cleanup()`/`last()` with error capture (matching `Group.dispose()`), rethrowing the first error after both complete.

#### 7. Strong Upward References in `Meta.parents` & `Meta.up` Leak Abandoned Parent Graphs
- **Where:** [packages/core/src/proxy.ts](../packages/core/src/proxy.ts#L129-L133), [L204-L217](../packages/core/src/proxy.ts#L204-L217)
- **Problem:** `child.parents` is a strong `Map<Meta, number>` and `meta.up` is a strong reference. If local component state wraps module-level shared state (`const local = $state({ shared })`), abandoning `local` on unmount leaves `local` strongly retained by `shared.parents` forever. Similarly, extracting a child proxy retains its abandoned parent via `meta.up`.
- **Fix:** Store `meta.up` and `meta.parents` entries using `WeakRef<Meta>`, pruning dead refs during `invalidate` and `isFollowed`.

#### 8. Deep Proxy, `defineProperty`, DAG, Server Linking & `$state.snapshot` Bugs
- **Where:** [packages/core/src/proxy.ts](../packages/core/src/proxy.ts#L242-L255), [L305-L376](../packages/core/src/proxy.ts#L305-L376), [L409-L413](../packages/core/src/proxy.ts#L409-L413), [L459-L495](../packages/core/src/proxy.ts#L459-L495), [L533-L562](../packages/core/src/proxy.ts#L533-L562)
- **Concrete bugs found:**
  1. **Shared DAG objects (`L245-255`):** `const shared = { n: 1 }; const p = proxy({ a: shared, b: shared })` creates two independent disconnected proxies (`p.a !== p.b`); fix by scoping a `seen: WeakMap<object, object>` per root `proxy()` graph.
  2. **Server `isShared` linking race (`L251-252, L409-413`):** `inherit(up, meta)` runs *after* `createProxy`'s `link()` loop, so lazily proxying a shared parent's child during an SSR render skips linking shared grandchildren. Move `if (up) inherit(up, meta); else created(meta);` before the `link()` loop.
  3. **`defineProperty` & missing traps (`L351-376`):** Early-return skips accessor-to-data and `enumerable` changes (leaving `meta.frozen` stale); `arr.length = null`/`false`/`''` skips index `0` and scans sparse arrays in O(N); `preventExtensions`/`setPrototypeOf` traps are missing (allowing `Object.freeze(p)` to break Proxy `[[Get]]` invariants in `snapshotMode`).
  4. **`frozenView` cycle bug (`L543-557`):** Plain cyclic objects with *no* reactive state are erroneously copied and frozen instead of returned unchanged.
  5. **`$state.snapshot` (`L459-495`):** `toJSON()` runs before `seen.set(...)` (infinite recursion if `toJSON` returns `this`/cycle); plain `Date`/`RegExp`/`Map`/`Set`/`TypedArray` are not cloned (mutating snapshot mutates live state); `visitInstance` uses `peek()` so `effect(() => snapshot(todo))` is untracked unlike plain proxies.

#### 9. `devtools` Time-Travel Crashes, `trace()` Unclosed Group & `entryState` Race
- **Where:** [packages/core/src/devtools.ts](../packages/core/src/devtools.ts#L35-L56), [L104](../packages/core/src/devtools.ts#L104), [L135-L155](../packages/core/src/devtools.ts#L135-L155); [packages/core/src/inspect.ts](../packages/core/src/inspect.ts#L70-L81); [packages/core/src/persisted.ts](../packages/core/src/persisted.ts#L261-L269)
- **Problem:**
  - `devtools.apply()` writes all keys from `snapshot(instance)` onto class instances, crashing on read-only `$derived` getters; `RESET` passes `initial` uncloned (corrupting it on subsequent edits); `stop()` doesn't cancel pending microtask `send`; `changed()` calls `JSON.stringify` (crashing on `BigInt`/cycles).
  - `trace()` opens `console.groupCollapsed()` before `source.peek()`, leaving console groups unclosed and crashing the observer if a `$derived` threw.
  - `entryState`'s microtask-deferred `reload()` creates a window where synchronous writes after `currententrychange` land on the *previous* history entry.
- **Fix:** Skip getter-only descriptors and clone `initial` in `devtools.apply()`; guard `stop()` with a `stopped` flag; wrap `trace()` in `try/finally { console.groupEnd(); }` with `try/catch` around `peek()`; check `this.#id() !== this.#loaded` before flushing in `Persisted`.

---

### P1 — High: `@re-runes/react` Runtime

#### 10. Render-Phase Mutation of `ScopeStore.pending` & `useInputs.kept` Under Concurrent Aborts
- **Where:** [packages/react/src/react/runes.ts](../packages/react/src/react/runes.ts#L229-L235), [L267](../packages/react/src/react/runes.ts#L267); [packages/react/src/react/effects.ts](../packages/react/src/react/effects.ts#L103-L110)
- **Problem:** Mutating `store.pending` and `kept` directly during render means an aborted/suspended transition overwrites committed comparison state—causing stale dependency version bumps and spurious `$derived`/`$effect` restarts on the next urgent render.
- **Fix:** Stage `kept` updates for commit (updating in `useLayoutEffect`/`useEffect`) and discard `store.pending` when a render aborts or throws.

#### 11. Global `handles` WeakMap Collides Across Components, Busting React Compiler Memoization
- **Where:** [packages/react/src/react/runes.ts](../packages/react/src/react/runes.ts#L331-L339), [L459-L483](../packages/react/src/react/runes.ts#L459-L483)
- **Problem:** `handles` is a module-level `WeakMap` keyed by `deep.version`. When `CompA` reads `cart.items` and `CompB` reads `cart.discount`, mutating `cart.discount` updates `handles.get(cart)`, giving `CompA` a new `Handle` reference on its next render and invalidating React Compiler's `$[i]` cache even though `cart.items` never changed.
- **Fix:** Store `handles` per-component on `ScopeStore` and key `useModuleRune` handles by the versions of their tracked `sources` rather than `deep.version`.

#### 12. `useStandIn` Double-Invokes Getters, `standIn` Misbinds `this`, & `tracked` Leaks Branch Dependencies
- **Where:** [packages/react/src/react/runes.ts](../packages/react/src/react/runes.ts#L492-L520), [L622-L675](../packages/react/src/react/runes.ts#L622-L675)
- **Problem:** `useStandIn` runs `Object.entries(live)` every render (calling every enumerable getter twice, once outside `frozenView`); `standIn` binds `this` to the ephemeral `out` object (breaking `delete this.x` and dynamic properties); `tracked` mutates `calls.read` during render and never prunes dependencies from taken-then-untaken branches.
- **Fix:** Inspect `Object.getOwnPropertyDescriptors(live)` in `useStandIn`; use a `Proxy(live, ...)` for `standIn` when methods exist; stage `calls.read` per render and prune unused keys on commit.

#### 13. `sameContents` Fails on `RegExp` Literals & Unwrapped `useFactory`/`useStore` Leak `rendering = true`
- **Where:** [packages/react/src/react/effects.ts](../packages/react/src/react/effects.ts#L74-L97); [packages/react/src/react/runes.ts](../packages/react/src/react/runes.ts#L724-L727), [L766-L776](../packages/react/src/react/runes.ts#L766-L776); [packages/react/src/internal.server.ts](../packages/react/src/internal.server.ts#L30-L45)
- **Problem:**
  - The transform wraps `RegExpLiteral`s in `fresh(/.../)`, but `sameContents()` rejects non-plain objects, restarting `$effect`/`$derived` on every render.
  - `useFactory` and `useStore` call `useRuneScope()` without `withRunes`'s `try/catch`, so throwing inside them leaves `rendering = true`.
  - `internal.server.ts`'s `useDerivedRune` permanently caches its first `.get()`, returning stale values if local `$state` is mutated later in the same synchronous Server Component render.
- **Fix:** Add `RegExp` comparison (`source` + `flags`) and cycle-pair tracking to `sameContents`; wrap `useFactory`/`useStore` in `try/catch { endRender(); throw e; }`; invalidate `internal.server.ts` derived cache when local state writes occur.

---

### P1 — High: `@re-runes/react` AST Transform

#### 14. Type Wrappers (`as`, `satisfies`, `!`, `<T>`) Break Tracking, `$effect` Inlining & Mutate Unrelated AST
- **Where:** [packages/react/src/transform/index.ts](../packages/react/src/transform/index.ts#L216-L233), [L1280-L1285](../packages/react/src/transform/index.ts#L1280-L1285), [L2025-L2032](../packages/react/src/transform/index.ts#L2025-L2032), [L2056-L2059](../packages/react/src/transform/index.ts#L2056-L2059)
- **Problem:** Calling `getCount!()` or `(getCount as Fn)()` bypasses `callee` checks so the call is not wrapped in `tracked()` (silently missing updates). `localFunction()` ignores type wrappers, causing `const fn = ((x) => ...) satisfies Fn` to re-run `$effect` every render. `unwrapTargets()` strips TS assertions from *unrelated* non-rune code across the whole file.
- **Fix:** Use dedicated `unwrapTypeParent`/`unwrapTypeNode` helpers across call-site/function checks, include `TSTypeAssertion` in `makesNew`, and scope `unwrapTargets` to rune bindings.

#### 15. Name Collisions (`$$scope`, Runtime Imports) & TS Generic Stripping in `hoist()`
- **Where:** [packages/react/src/transform/index.ts](../packages/react/src/transform/index.ts#L436), [L1672-L1676](../packages/react/src/transform/index.ts#L1672-L1676), [L1724-L1734](../packages/react/src/transform/index.ts#L1724-L1734), [L1812-L1829](../packages/react/src/transform/index.ts#L1812-L1829)
- **Problem:** `$$scope` is hardcoded without scope collision checks; `imported()` ignores inner-scope bindings (a local `useStateRune` shadows the injected import); `hoist()` strips TS generics/type annotations and collapses `forwardRef` arity to `...$$args` (`length === 0`).
- **Fix:** Allocate UIDs via `scope.generateUid`, check inner scopes in `imported()`, and preserve generic/parameter types (and `(props, ref)` arity for `forwardRef`).

#### 16. `inEventHandler` Breaks `on*` Render Props, `$effect` Dependency Bugs, `import/export type` Failures, Class Rune Bugs & BigInt `n++` Crash
- **Where:** [packages/react/src/transform/index.ts](../packages/react/src/transform/index.ts#L457-L462), [L763-L768](../packages/react/src/transform/index.ts#L763-L768), [L818-L863](../packages/react/src/transform/index.ts#L818-L863), [L1238-L1244](../packages/react/src/transform/index.ts#L1238-L1244), [L1388-L1398](../packages/react/src/transform/index.ts#L1388-L1398), [L1536-L1551](../packages/react/src/transform/index.ts#L1536-L1551), [L1878-L1889](../packages/react/src/transform/index.ts#L1878-L1889), [L2039-L2091](../packages/react/src/transform/index.ts#L2039-L2091), [L2177-L2198](../packages/react/src/transform/index.ts#L2177-L2198)
- **Concrete bugs found:**
  - **Render props (`L2177-2198`):** `<List onRender={() => <span>{app.label}</span>} />` matches `/^on[A-Z]/`, emitting `useModuleRune($$scope, app, [])` (watching zero keys — component never updates).
  - **JSX member tags (`L1238-1244`):** `<ui.Button />` where `ui` is shared state is silently skipped.
  - **`madeInRender` (`L2043`):** `const { items = [] } = useData()` and `const box = { v: useData() }` omit `$$fresh(...)`, re-running `$effect` every render.
  - **Type-only imports/exports (`L457-462, L1836-1843, L1878-1889`):** `import type * as R from '@re-runes/react'` throws; `export type { total }` on a `$derived` falsely throws.
  - **Class runes (`L763-768, L818-863, L935-942`):** `ClassAccessorProperty` check is dead because `'decoratorAutoAccessors'` isn't enabled in parser plugins; `TSParameterProperty` (`constructor(public x) { this.x = $state(x) }`) isn't caught; `#private` keeps invalid type annotations; `checkDerivedField` ignores barrel/`reactivity`/`window` shared imports.
  - **Object accessors & BigInt (`L1388-1398, L1536-1551`):** Computed `{ get [k]() {}, set [k](../v) {} }` overwrites and drops the getter; statement `n++;` emits `n.set(n.get() + 1)` which throws `TypeError` on `BigInt` (unlike expression `x = n++` which uses `$$update`).

---

### P1 — High: Ecosystem Integrations & Packaging

#### 17. Bundler / Vite / Next.js / Query / ESLint High-Impact Gaps
- **`follow.ts` & `unplugin.ts`** ([follow.ts:23-28,55](../packages/react/src/follow.ts#L23-L28), [unplugin.ts:28-50,83](../packages/react/src/unplugin.ts#L28-L50)):
  - `SPECIFIER` regex breaks on comments containing quotes/parens inside multiline imports and false-marks barrels on commented-out `*.rune` exports.
  - `PACKAGE_FILE` blocks re-exporting `@re-runes/react/reactivity/window` through app barrels and symlinked workspace `.rune` files.
  - `unplugin.ts` only implements Vite 6+ `hotUpdate` (not Vite 5 `handleHotUpdate`), doesn't normalize Windows paths, and never prunes `watchedBy` entries.
- **Next.js** ([next.ts:15,27-34](../packages/react/src/next.ts#L15-L34), [next-navigation.ts:28-46](../packages/react/src/next-navigation.ts#L28-L46)):
  - `next.ts` omits `experimental.turbo.rules` for Next.js 15.0–15.2 despite `"next": "^15 || ^16"`.
  - `useSearchParam().set()` reads `window.location.search` directly; consecutive `a.set(1); b.set(2)` calls overwrite each other under real App Router async transitions, and no-op writes trigger redundant navigations.
- **TanStack Query** ([query.ts:57-61,125-137,219-225](../packages/react/src/query.ts#L57-L61)):
  - Inside `useFactory`, `observer.setOptions` runs in post-commit `CommitQueue` (`useEffect`), lagging by one full React render (and running `mutate()` with stale options if called in the same handler).
  - `createQuery` calls `options()` 3× on mount and runs a redundant `setOptions` after `subscribe`; calling `createQuery` outside `useFactory`/`$effect.root` silently leaks an immortal `effectRoot`.
- **ESLint** ([eslint.ts:12-16,141-143,183-189,255-275](../packages/react/src/eslint.ts#L183-L189)):
  - `no-snapshot-mutation` misses aliasing an existing snapshot (`const copy = todo; copy.done = true`); `no-factory-in-render` misses `persisted`/`searchParam`/`entryState`/`createContextStore`, barrel imports, and namespace calls.
- **Dual-Package ESM/CJS Split Singleton Hazard** ([packages/core/package.json](../packages/core/package.json#L31-L73), [packages/react/package.json](../packages/react/package.json#L48-L88)):
  - Both packages ship ESM (`.js`) and CJS (`.cjs`) while storing critical singletons (`activeObserver`, `runningEffect`, `rendering`, `outside`, `handles`) in module-local variables without a `Symbol.for('re-runes.core...')` registry on `globalThis`. Mixing ESM and CJS imports (common in Next.js/webpack/Vitest) silently splits the reactive graph.

---

## 3. Medium & Low Findings Summary (`P2` – `P3`)

| Area | Severity | Summary & Location |
| :--- | :---: | :--- |
| **Core Graph** | P2 | Disposed `EffectNode` still calls `scheduler` if disposed mid-batch & retains `scheduler` ([graph.ts:288-299,343-352](../packages/core/src/graph.ts#L288-L299)); `WatchedSignal` `start`/`stop` exceptions break subscription/disposal loops ([graph.ts:69-77,134-144](../packages/core/src/graph.ts#L69-L77)); `abort(node)` runs tracked instead of `untrack()` ([graph.ts:34-39](../packages/core/src/graph.ts#L34-L39)). |
| **Core Proxy & Built-ins** | P2 | `meta.props` ([proxy.ts:371,387](../packages/core/src/proxy.ts#L371-L387)) and `Keys<K>` ([reactivity.ts:19-41](../packages/core/src/reactivity.ts#L19-L41)) never prune deleted/missing keys; `rawField` doesn't `unview()` snapshots ([proxy.ts:698,712](../packages/core/src/proxy.ts#L698-L712)); `ReactiveSet` ES2025 algebra methods bypass `shown()` ([reactivity.ts:187-210](../packages/core/src/reactivity.ts#L187-L210)); `Persisted` mishandles `undefined` initial values & un-cleared `#queued` on key move ([persisted.ts:134,195-214](../packages/core/src/persisted.ts#L134)); `SearchParam` `default: null` turns into `undefined` and wakes all params on change ([search-params.ts:22,87](../packages/core/src/search-params.ts#L22)). |
| **React Runtime** | P2 | `$derived` `AbortSignal` never aborts on real unmount ([react/runes.ts:396-402](../packages/react/src/react/runes.ts#L396-L402)); `useLatestStarted` allocates `deferred()` every render ([react/effects.ts:138](../packages/react/src/react/effects.ts#L138)); `primitives.clear()` at 1,000 entries causes app-wide cache bust ([react/runes.ts:477,485](../packages/react/src/react/runes.ts#L477-L485)); `DerivedHandle.set` calls `unview` instead of `stateOf` ([react/runes.ts:324](../packages/react/src/react/runes.ts#L324)); `Computed.recompute` caches React `SuspenseException` on `use(promise)` ([graph.ts:248-252](../packages/core/src/graph.ts#L248-L252)). |
| **Transform & Tooling** | P2 | `follow.ts` has no cross-file memoization, omits `.cts`/`.cjs`, and has a Windows drive-root bug ([follow.ts:16,53](../packages/react/src/follow.ts#L16)); `next.ts` pushes `enforce: 'pre'` before user webpack callback and rejects function configs ([next.ts:19-24,57](../packages/react/src/next.ts#L19-L24)); `next-loader.ts` drops `inputMap` ([next-loader.ts:48-49](../packages/react/src/next-loader.ts#L48-L49)); `query.ts` skips `snapshot()` on `invalidates`; `eslint.ts` flags Next.js `GET`/`POST` route handlers ([eslint.ts:13](../packages/react/src/eslint.ts#L13)). |
| **Packaging & Config** | P2 | Oracle tests aren't wired into default `npm test`/CI; `tsconfig.json` lacks `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes`; `sideEffects` array in `packages/react/package.json` is manually maintained; `DESIGN.md` has minor drift vs. current subscription granularity. |
| **Polish** | P3 | Missing `batch()` in `Group.dispose()`/`deferred.start()` ([owner.ts:33-45,111-120](../packages/core/src/owner.ts#L33-L45)); `inspect.ts` bare `process.env.NODE_ENV` & missing `DEV` guard in `inspection()` ([inspect.ts:11,26-40](../packages/core/src/inspect.ts#L11)); `CommitQueue.depth` not reset before throwing ([react/effects.ts:45-50](../packages/react/src/react/effects.ts#L45-L50)). |

---

## 4. Architectural & Maintainability Refactors

### A. Decompose `packages/react/src/transform/index.ts` (2,273 lines → 9 focused modules)
Currently one monolithic file couples preflight filtering, AST predicates, unit discovery, rune declarations, class fields, effects, read/write routing, accessor lowering, and import rewriting — and repeats quadratic AST scans (`containsJsx`, `privateUses`, `writesIn`, `privateNames`).
- Split into: `ast.ts`, `preflight.ts`, `context.ts`, `units.ts`, `runes.ts`, `classes.ts`, `effects.ts`, `reads-writes.ts`, `accessors.ts`, orchestrated by a ~50-line `index.ts`.
- Merge per-class field scans into a single class pass and cache `containsJsx` in a `WeakMap<t.Node, boolean>`.

### B. Reconcile Duplication & Drift with `packages/transform`
- `interop.ts` is verbatim duplicated; `errors.ts` and core helpers (`isExportReference`, `isExported`, `privateUses`, `removeShadows`) are duplicated with behavioral drift (e.g., `packages/transform` uses `MagicString` and preserves class field types, whereas `packages/react` uses `@babel/generator` and handles TS wrappers).
- Extract shared pure AST/diagnostic utilities (or decide explicitly whether `@re-runes/react` should share a common base package with `@re-runes/transform`).

### C. Modularize `packages/core/src/proxy.ts` (819 lines)
- Split into `render-mode.ts`, `proxy.ts`, `snapshot.ts` (deduplicating the 4 `Reflect.ownKeys` + `defineProperty` loops), and `instance.ts` (`FieldSignal`, `derivedField`, `instanceView`, `checkHeld`).

---

## 5. Prioritized Improvement Roadmap

### Phase A — Quick Wins (Low effort, high impact)
1. **Fix `screenLeft`/`screenTop` infinite rAF loop** in [window.ts](../packages/core/src/window.ts#L20-L26) (value-change check).
2. **Propagate `outer.wrote` in `EffectNode.run()`** ([graph.ts:338](../packages/core/src/graph.ts#L338)) + wrap `abort(node)` in `untrack()` + check `if (this.disposed) return;` in `EffectNode.flush()`.
3. **Fix `owned()`/`effectRoot()` cleanup error isolation** ([owner.ts:59-62,95-98](../packages/core/src/owner.ts#L59-L62)) and `trace()` `try/finally { console.groupEnd() }` ([inspect.ts:70-81](../packages/core/src/inspect.ts#L70-L81)).
4. **Add `onServer()` guards** to `ReactiveValue`/`Persisted` `start` wrappers and `reload()`/`#storage()`.
5. **Fix `sameContents` for `RegExp`**, `useFactory`/`useStore` `try/catch { endRender() }`, `DerivedHandle.set`/`rawField` `stateOf`/`unview`, and `devtools` `stopped` + `initial` clone + read-only descriptor skip.
6. **Fix `BigInt` `n++`** and `import type`/`export type` in [transform/index.ts](../packages/react/src/transform/index.ts), plus prune `meta.props` on delete and `Keys<K>` on unwatched.

### Phase B — Targeted Correctness & Concurrency Hardening
1. **Fix React 19 concurrent tearing (`P0 #1`):** Per-render `getSnapshot` wrapper in `useRuneScope`.
2. **Fix render/hydration mode lifecycle (`P0 #2`) & multi-root SSR hydration (`P1 #4`):** Stack-safe `rendering`/`hydrating`, commit-safe cleanup phase, and `subs.size > 0` `#stood` flush.
3. **Eliminate render-phase mutations & `handles` collisions (`P1 #10–12`):** Commit-stage `useInputs.kept`/`ScopeStore.pending`/`calls.read`, move `handles` onto `ScopeStore` keyed by `sources`, and fix `useStandIn` double-getter + `Proxy`-based `standIn`.
4. **Fix `proxy.ts` invariants (`P1 #7–8`):** `WeakRef` `parents`/`up`, per-root DAG `seen` map, server `inherit()` ordering, `defineProperty`/array truncation, `frozenView` cycle bug, and `$state.snapshot` `toJSON` cycle guard.
5. **Harden `transform/index.ts` edge cases (`P1 #14–16`):** Type-wrapper helpers, UID allocation for `$$scope`/imports, `on*` render prop fix, `TSParameterProperty` & `checkDerivedField` fixes.
6. **Harden integrations (`P1 #17`):** `Symbol.for` global singleton registry for ESM/CJS safety; `query.ts` immediate `setOptions` sync & 1× initial `options()` call; `useSearchParam` consecutive update batching; Vite 5 `handleHotUpdate` + path normalization; `follow.ts` comment-safe scanner & reactivity re-export support.

### Phase C — Architectural Refactors
1. Split `packages/react/src/transform/index.ts` into 9 focused modules + reconcile shared utilities with `packages/transform`.
2. Split `packages/core/src/proxy.ts` into 4 focused modules.
3. Add oracle tests to CI/default verification and tighten `tsconfig.json` (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).

---

## 6. Model Selection Summary

| Track | Model Used | Focus | Key Value Delivered |
| :--- | :---: | :--- | :--- |
| **Track 1** | `pro` | Core signal graph, scheduling & ownership | Caught `CYCLE_LIMIT` bypass via child effect, multi-root SSR hydration bug, `owned` cleanup skip, `WatchedSignal` exception leaks. |
| **Track 2A** | `pro` | Core deep proxy & snapshots | Caught `Meta.parents`/`up` memory leaks, DAG proxy split, server `isShared` linking race, `defineProperty` & `frozenView`/`toJSON` cycle bugs. |
| **Track 2B** | `flash` | Core built-ins, persistence & devtools | Caught `screenLeft`/`screenTop` infinite rAF loop, SSR `window` crash, `devtools` `$derived`/reset bugs, `trace()` unclosed group, `Keys<K>` leak. |
| **Track 3** | `pro` | React runtime, concurrency & SSR | Caught both **P0** issues (React 19 `useSyncExternalStore` tearing & global `rendering`/`hydrating` corruption), `handles` memo busting, `useStandIn` double-getters, `RegExp` thrashing. |
| **Track 4** | `pro` | AST transform & `packages/transform` drift | Audited all 2,273 lines: caught TS wrapper tracking bypass, `$$scope` collision, `on*` render prop bug, `BigInt` `n++` crash, `import/export type` bugs, and designed 9-module split. |
| **Track 5** | `flash` | Next.js, bundlers, Query & ESLint | Caught `follow.ts` regex & `PACKAGE_FILE` bugs, Vite 5 HMR gap, Next 15.0–15.2 Turbopack gap, `useSearchParam` overwrite, `query.ts` 1-render lag, ESLint false negatives. |
| **Track 6** | `flash_lite` | Packaging, dual-package hazard & test gaps | Flagged ESM/CJS dual-package singleton risk, `sideEffects` maintenance, `tsconfig` strictness, oracle test exclusion, and `DESIGN.md` drift. |
| **Phase 2** | `inherit` | Verification & synthesis | Spot-checked top P0/P1 findings against source code and synthesized the prioritized roadmap. |
