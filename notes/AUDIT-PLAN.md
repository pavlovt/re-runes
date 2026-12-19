# Plan: fixing the findings of AUDIT.md

Written 2026-12-13 against 0.7.0 (commit 2f2b242). AUDIT.md came from another tool,
and that tool checked only some of its own findings. So every step below starts
with a test that reproduces the finding. If the test passes before the fix, the
finding is dropped and noted in the milestone's commit message.

## 1. What the check against the code found

| Finding | Verdict | Evidence |
| :--- | :--- | :--- |
| #1 `getSnapshot` identity (P0) | Confirmed in our code; React's side is plausible | `store.getSnapshot` is one stable arrow ([runes.ts](../packages/react/src/react/runes.ts)), and `pending` is set after `useSyncExternalStore`. A `startTransition` test must show the tearing. |
| #2 flat `rendering`/`hydrating` flags (P0) | Confirmed | `endRender()` in `withRunes`'s `catch` and the microtask reset are module-wide. |
| #3 `CYCLE_LIMIT` bypass | Confirmed by reasoning | `effect()` runs a new node at once, so the child writes while `outer` is the parent; `wrote` is not passed up. |
| #4.1 multi-root `#stood` | Confirmed | `#stood` is cleared only in the `start` callback, which runs on the first subscriber ([subscriber.ts:38-45](../packages/core/src/subscriber.ts#L38-L45)). |
| #4.2 server `watch()` crash | Partly wrong | `#storage()` already catches the `ReferenceError`. Whether `watch()` subscribes on the server needs a test. |
| #5 `screenLeft`/`screenTop` every frame | Confirmed | `everyFrame` calls `update()` with no comparison ([window.ts:20-26](../packages/core/src/window.ts#L20-L26)). |
| #6 owner cleanup skipped | Confirmed | [owner.ts:59-62, 95-98](../packages/core/src/owner.ts#L59-L62) |
| #11 `handles` busts the compiler cache | Real, but lower than P1 | Structural sharing keeps `cart.items` the same object, so only the read is recomputed. Downstream memoization holds. Measure it before redesigning. |
| #13 `sameContents` and `RegExp` | Confirmed | A `RegExp` is not plain, so the function returns `false` ([effects.ts:74-97](../packages/react/src/react/effects.ts#L74-L97)). |
| #16 `BigInt` `n++` statement | Confirmed | A discarded update emits `get() + 1` with a numeric literal ([transform/index.ts:1388-1393](../packages/react/src/transform/index.ts#L1388-L1393)). |
| Oracle tests not in `npm test` | **Wrong** | `test/*.test.ts` in [vitest.config.ts](../packages/core/vitest.config.ts) also matches `graph.oracle.test.ts`. |
| `tsconfig` lacks `noUncheckedIndexedAccess` | **Wrong** | It is set in core and react. `exactOptionalPropertyTypes` is a style choice, not a bug: dropped. |
| All others | Plausible, not yet checked | Each milestone checks them with a reproducing test first. |

## 2. How the work runs

- One milestone at a time, numbered after the roadmap (M27 onward), with one commit each on `main` and no push.
- Each milestone bumps the version of the packages it changes, in the same commit: a patch (0.7.x) for fixes, a minor bump for the two decisions in section 4 if they change behavior.
- Before a milestone that touches more than about 5 source files or changes behavior, post a short plan and wait for approval. That applies to M30, M32, M33, M35 and M36.
- Checks after each milestone: `npm run build`, `npm test`, `npm run typecheck` (root). Add the bundler or Playwright CI jobs where the milestone touches them.
- **Models and effort.** "Opus plan → Sonnet work → Opus review" means the `opus-plan`, `sonnet-work` and `opus-review` agents. They run only when you ask, with the trigger words from their descriptions. Effort follows the earlier rule of thumb: high for any change to `graph.ts`, `proxy.ts` or React's render lifecycle, medium for mechanical work.

## 3. Milestones

### M27: core quick fixes (graph, owner, window, inspect)
- #5: `everyFrame` keeps the last value and calls `update()` only on a change.
- #3: in `EffectNode.run`'s `finally`, add `if (outer && this.wrote) outer.wrote = true`.
- #6: `owned()` and `effectRoot()` run `group.dispose()` and the outer cleanup with error capture, then throw the first error.
- P2 graph: `flush()` skips a node that was disposed while queued; `abort(node)` runs in `untrack`; `WatchedSignal` start/stop errors no longer break subscribe/unsubscribe.
- #9 `trace()`: `try/finally { console.groupEnd() }`. P3: `batch()` in `Group.dispose`; the `DEV` guard in `inspect.ts`.
- **Model:** Sonnet 5.5, **high** (it touches `graph.ts`), then an Opus review at medium. Small diff, 4 files.

### M28: core server, hydration and built-ins
- #4.1: clear `#stood` whenever a subscriber attaches outside the server and outside hydration, not only on the first subscribe (the same in `Persisted`).
- #4.2: write the server test first, and guard `start` only if it fails.
- #9: devtools `apply()` skips getter-only keys; it clones `initial` on reset; a `stopped` flag cancels the pending `send`; `changed()` tolerates `BigInt` and cycles. Fix the `entryState` reload race.
- P2: prune `Keys<K>` on unwatch; `ReactiveSet` algebra methods go through `shown()`; `Persisted` handles an `undefined` initial value and clears `#queued` on a key move; `SearchParam` keeps `default: null`.
- **Model:** Sonnet 5.5, **high**. 6–7 files, so post the plan first.

### M29: React runtime quick fixes
- #13: `sameContents` compares `RegExp` by `source` + `flags` and tracks cycle pairs. `useFactory`/`useStore` get the same `try/catch { endRender() }` as `withRunes`, as a stop-gap until M30. The server `useDerivedRune` drops its cache when local state is written.
- P2/P3: `DerivedHandle.set` (check `unview` against `stateOf` with a test); `useLatestStarted` allocates once; `CommitQueue.depth` is reset before throwing.
- **Model:** Sonnet 5.5, **medium**; Opus review at medium.

### M30: React concurrency and render lifecycle (both P0s, #10, `use()` in `$derived`)
- #1: give `useSyncExternalStore` a fresh `getSnapshot` each render. First write a `startTransition` test that yields mid-render and writes a newly read signal (React's `act` plus `scheduler` yielding).
- #2: replace the flat `rendering`/`session`/`hydrating` with state that survives a sibling suspending, child cleanups that run before the parent's insertion effect, time slicing, and server rendering (no `setHydrating(true)` and no stuck `rendering` on the server). Write one test per case in the audit.
- #10: stage `useInputs.kept` and `ScopeStore.pending` for commit, and drop them when a render is thrown away.
- P2: `Computed.recompute` must not cache React's `SuspenseException`. The `$derived` `AbortSignal` aborts on a real unmount.
- Update DESIGN.md (render mode and hydration).
- **Model:** **Opus 5.5 throughout.** Opus plan at **xhigh**, work with Opus 5.5 at **high** (not Sonnet: the tests depend on React's lanes and commit order), then an Opus review at high. This is the riskiest milestone; post the plan first.

### M31: handles, `useStandIn`, `tracked` (#11, #12)
- #11: first measure whether shared handles cost anything visible (React Compiler fixture plus a profile). Change it only if they do.
- #12: `useStandIn` inspects descriptors instead of calling getters; `standIn` keeps `this` on the live object; `tracked` stages `calls.read` and prunes it on commit.
- **Model:** Opus plan at **high**, then Sonnet work at high and an Opus review.

### M32: `proxy.ts` correctness (#8)
- Server `inherit()` runs before the `link()` loop; the `defineProperty` early return goes; array truncation handles `length = null/false/''` and is O(set keys); add `preventExtensions`/`setPrototypeOf` traps; `frozenView` returns plain cyclic data unchanged; `$state.snapshot` registers in `seen` before `toJSON`, clones `Date`/`RegExp`/`Map`/`Set`/typed arrays, and tracks instance reads.
- The shared-object case (`p.a !== p.b`) is a behavior decision: see section 4.
- **Model:** Opus plan at **high**, then Sonnet work at **high** (the `proxy.ts` rule) and an Opus review at high. Run the Svelte and Preact conformance suites.

### M33: proxy memory (#7, `meta.props`)
- `WeakRef` for `Meta.parents`/`Meta.up`, or another way to cut the upward links, plus pruning `meta.props` on delete. It touches the hot path, so add a benchmark and a `--expose-gc` test.
- **Model:** Opus plan at **xhigh** (a design choice with a cost on every write), then Sonnet work at high and an Opus review at high.

### M34: transform correctness (#14, #15, #16)
- One fixture per bug: type wrappers (`!`, `as`, `satisfies`, `<T>`) at call sites and in `localFunction`; `unwrapTargets` limited to rune bindings; `$$scope` and runtime imports through `scope.generateUid` and inner-scope checks; `hoist()` keeps generics and `forwardRef` arity; `on*` render props that return JSX; `<ui.Button />`; `madeInRender` with defaults and object literals; `import type * as` and `export type { derived }`; enable the `decoratorAutoAccessors` parser plugin; `TSParameterProperty`; computed accessor pairs; `BigInt` `n++` through `$$update`.
- Check each bug against `packages/transform` too, and fix it there if it has the same bug (Vue and Angular).
- Every fixture must still compile under React Compiler with `panicThreshold: 'all_errors'`.
- **Model:** Sonnet 5.5 at **high**, fixture first for each bug; an Opus review at medium.

### M35: integrations (#17 except dual packaging; P2 tooling)
- `follow.ts`: a scanner that is safe with comments, re-exports of `reactivity/window`, symlinked workspaces, `.cts`/`.cjs`, the Windows drive root and a cache per build. `unplugin.ts`: Vite 5 `handleHotUpdate`, path normalization, pruning `watchedBy`.
- `next.ts`: `experimental.turbo.rules` for Next 15.0–15.2, rule order, function configs; `next-loader` passes `inputMap`. `useSearchParam`: batch consecutive `set()` calls and skip no-op writes.
- `query.ts`: `setOptions` immediately, `options()` once on mount, a warning when created with no owner, `snapshot()` on `invalidates`.
- ESLint: aliased snapshots, the missing factories (`persisted`, `searchParam`, `entryState`, `createContextStore`), barrel and namespace calls; Next route handlers no longer flagged.
- **Model:** Sonnet 5.5 at **medium**, split into two commits (bundlers/Next, then runtime/ESLint); many files, so post the plan first.

### M36: two copies of core (dual ESM/CJS packages)
- Decision first (section 4), then the change and a bundler test that loads both copies.
- **Model:** Opus plan at **high** for the options; Sonnet work at medium.

### M37 (optional): refactors, only after M30–M35
- Share `interop.ts`/`errors.ts` and the pure AST helpers between `packages/react/src/transform` and `packages/transform`, and decide which one owns what. Opus plan at **high**.
- Split `transform/index.ts` (2,273 lines) and `proxy.ts` (819 lines) by the `/simplify` rules: no behavior change, existing tests unchanged, one move at a time. Sonnet 5.5 at **medium**. Worth it only if more transform work is coming; otherwise skip.
- Fix the drift in DESIGN.md on subscription granularity. Sonnet 5.5 at **low**.

## 4. Decisions for you before the milestones that need them

1. **M32: shared objects in one `$state`.** Should `proxy({ a: shared, b: shared })` give one proxy (`p.a === p.b`)? Check what Svelte 5 does first: re-runes follows Svelte, and the conformance tests are the spec.
2. **M33: `WeakRef` upward links.** They fix the leak but slow every write. The alternative is to document "don't wrap shared state in local state".
3. **M36: dual packages.** (a) ESM-only exports: breaking, a minor bump before 1.0. (b) A `Symbol.for` registry on `globalThis` for the singletons. (c) A dev-mode warning when a second copy loads. Recommendation: (c) now, since it also catches duplicate installs; (a) or (b) only if a real app hits the problem.
4. **M37:** whether to do the refactors at all.

## 5. Dropped from AUDIT.md

- Oracle tests "not run by default": they are (see section 1).
- `noUncheckedIndexedAccess`: already on. `exactOptionalPropertyTypes`: not a bug.
- `sideEffects` maintained by hand: no bug shown. Revisit only if a bundler test fails.
