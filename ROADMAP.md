# re-runes — roadmap

How to build everything in [DESIGN.md](DESIGN.md), milestone by milestone.

Rules for every milestone:

- Run its **Done when** checks as you reach them. Don't start the next milestone while one fails.
- When a milestone settles a design question, write the decision into DESIGN.md in the same commit.
- Tests come with the code, not after it.

## Phase 1 — go/no-go (M0–M4)

The aim is to prove the risky parts work before building everything: tracking which state a component reads during render, the code transform, React Compiler compatibility, and Next.js loader order. If M2 or M4 fails, stop and revisit the design.

### M0 — Repo setup

- `package.json` for the single package `@re-runes/react`, ESM + CJS output, `exports` map with entries `.`, `./internal`, `./next`, `./vite` (empty stubs for now).
- TypeScript (strict), `tsup` for the build, `vitest` for tests.
- Scripts: `build`, `test`, `typecheck`.
- GitHub Actions CI running the three scripts on Node 20 and 22.
- `.gitignore`, `LICENSE` (MIT), `peerDependencies: { "react": "^19" }`.

**Done when:** `npm run build`, `npm test` and `npm run typecheck` pass locally and in CI.

### M1 — Signal core (no React)

Folder `packages/core/src/`. A small push-pull reactive graph:

- `signal(v)`: `get`, `set`, equality check (`Object.is`).
- `computed(fn)`: lazy, cached, auto-tracked dependencies, recomputes only when a dependency changed.
- `effect(fn)`: runs, tracks, re-runs on change, cleanup function, `dispose`.
- `batch(fn)` and `untrack(fn)`.
- A scheduler hook so the React layer can decide when effects run.
- Deep proxy for `$state`: objects, arrays (incl. `push`, `splice`, `length`, index writes), nested objects created lazily, one signal per property plus one per object for "keys changed" (`Object.keys`, `for…in`, `in`).
- Leave untouched: class instances other than plain objects/arrays, `Date`, `Map`, `Set` (Svelte has `SvelteMap` etc.; ours come later).
- `raw(v)`: a signal with no proxy.
- `snapshot(v)`: deep plain copy, handles cycles.
- Immutable render snapshots: each proxy keeps a version, and a frozen, structurally shared snapshot is rebuilt only for changed parts.

**Done when:** unit tests cover: diamond dependencies compute once, unused computeds don't recompute, effect cleanup order, `batch` gives one notification, array mutations notify, unchanged sub-objects keep their snapshot reference, changed ones get a new one, snapshots are frozen.

### M2 — React binding and the render-scope spike (go/no-go #1)

Folder `packages/react/src/react/`. Write the code the transform will later generate **by hand**, to test the runtime in React first.

- `useRuneScope`, `useStateRune`, `useRawRune`, `useDerivedRune`.
- Subscription through `useSyncExternalStore`, keyed on a version number of the signals read in the last committed render.
- Snapshot reads during render, live proxy outside render.
- Dev error when a frozen snapshot is mutated, naming the fix.
- **Spike:** try the three "end of render" approaches from DESIGN.md. Pick one and record why in DESIGN.md.

Test setup: React 19, `@testing-library/react`, and the React Compiler Babel plugin run over the test components in vitest.

**Done when** all of these pass, with and without React Compiler:

- A local `$state` primitive and object re-render the component.
- A component reading shared module state re-renders, one that doesn't read it does not.
- A `memo` child receiving part of the state updates when that part changes and doesn't when another part does.
- StrictMode (double render, double effects) gives correct results and no leaked subscriptions.
- `startTransition` and a Suspense boundary that suspends mid-render don't lose or leak tracking.
- React Compiler reports no bail-outs for the hand-written components.

### M3 — The transform

Folder `packages/react/src/transform/`. Parser: `@babel/parser` + `@babel/traverse` + `@babel/generator` internally (mature, gives source maps; the user never configures Babel). Revisit oxc only if speed is a problem.

- Rewrite files that import from `@re-runes/react` or from a `*.rune` path; skip all others (text check before parsing). Runes outside components and hooks only in `*.rune` files.
- Find runes by their import binding, not by name, so aliasing and shadowing work.
- In components (capitalized functions, incl. arrow functions and those wrapped in `memo`/`forwardRef`) and custom hooks (`use*`): runes → the hooks from M2, `useRuneScope` inserted first.
- At module top level: runes → plain signals/proxies/computeds.
- In other functions (factories such as `function createCounter() { let n = $state(0); … }`, which Svelte users write a lot): runes → plain signals. **Design question for this milestone:** calling a factory in a component body creates new state every render. Decide between a compile error, a dev warning, or a helper (e.g. auto-wrapping the call in a hook), and record it in DESIGN.md.
- Rewrite reads to `.get()` and `=`, `+=`, `++` (prefix/postfix, as expressions too) to `.set()`, across nested closures, JSX, template literals, optional chaining.
- `$derived(expr)` → `computed(() => expr)`.
- Compile errors with code frames: a rune in a condition/loop of a component, exporting `$state` that is assigned to or any `$derived`, reassigning a `$derived`, a rune outside a variable declaration, a rune in a class component.
- Source maps.

**Done when:** fixture tests (`input.tsx` → expected `output.tsx`) cover every bullet above plus shadowed names, destructuring (stays non-reactive, as in Svelte), and TypeScript syntax (types, `as`, `satisfies`, generics); every compile error has a test; running the M2 behaviour tests on transformed source instead of hand-written code passes.

### M4 — Next.js integration (go/no-go #2)

- `@re-runes/react/next`: `withReRunes(config)` adds a webpack loader (`enforce: 'pre'`) and a `turbopack.rules` entry, and merges with existing config instead of replacing it.
- `examples/next/`: an App Router app using the local package, React Compiler on. Pages: local counter, shared cart module, a `memo` list, a Server Component page importing a shared module.
- Playwright tests against `next dev` and `next build && next start`, both with webpack and Turbopack.
- Follow imports through plain `.ts`/`.js` files: a component that reaches a `*.rune` file through a barrel or helper is rewritten too, and rebuilt when those files change. Stop at `.tsx`, `.jsx` and `node_modules`. If Turbopack can't do it, decide with the user.
- From M3: the Server Component page must not get hooks (`react-server` build or skipping); route handlers (`GET`, `POST`) are not components; Fast Refresh still works with `withRunes`.

**Done when:** all Playwright tests pass in all four modes; a component that imports shared state through a barrel updates in all four; a check confirms React Compiler ran on our output (e.g. its memo cache appears in the built code); errors in transformed files point to the original line.

**Result (2026-12-08):** go. Limits are in DESIGN.md under "Decisions from M4".

**Go/no-go decision:** if M2 and M4 pass, continue. If not, record what failed in DESIGN.md and decide with the user before going on.

## Phase 2 — v1 (M5–M11)

### M5 — Effects

- `$effect` → `useEffect`, `$effect.pre` → `useLayoutEffect`, both re-running only when read state changes, without React deps arrays doing the work.
- Cleanup on re-run and unmount; StrictMode double-invoke behaves like React's own effects.
- `$effect.root` for modules: returns `dispose`; `$effect` at module top level is a compile error pointing to `$effect.root`.
- Effects that write state: no infinite loops for the common case, a clear dev error after N iterations otherwise.

**Done when:** tests cover all bullets, with and without React Compiler, and the example app has an effect page with Playwright tests passing.

**Result (2026-12-08):** done. One change from the first bullet: values that are not state do reach React as deps, written by the transform. Limits are in DESIGN.md under "Decisions from M5".

### M6 — `$state` in class fields

As in Svelte: `class Todo { done = $state(false); text = $state.raw(''); label = $derived(...) }`.

- The transform rewrites rune class fields (`$state`, `$state.raw`, `$derived`, `$derived.by`) into a private signal plus a `get`/`set` accessor pair, so `todo.done = true` and `todo.done` keep working from outside the class.
- Also rune assignments in the constructor (`this.done = $state(done)`), as Svelte allows.
- Public and `#private` fields; TypeScript field syntax (types, modifiers, `declare`).
- Instances work as module state and inside `$state` objects/arrays (the proxy leaves the instance alone; its own fields are reactive).
- In components, `new Todo()` in the body follows the decision M3 made for factory calls.
- Render snapshots and `$state.snapshot` of class instances: decide what they contain (e.g. call `toJSON` if present, like Svelte) and record it in DESIGN.md.
- Compile errors: a rune in a class field of a class component, a rune in a method body, reassigning a `$derived` field.

**Done when:** fixture tests cover every bullet; behaviour tests (local instance, shared module instance, `memo` child reading one field) pass with and without React Compiler; the example app has a class-based todo page with Playwright tests passing.

**Result (2026-12-08):** done. Decisions and limits are in DESIGN.md under "Decisions from M6".

### M7 — Server rendering and Server Components

- `getServerSnapshot` for every subscription; hydration tests show no mismatch warnings.
- `react-server` export condition: a build where `$state` returns the plain value, `$derived` computes once, effects do nothing. The transform produces code that works with either build. (M4 added this build of `@re-runes/react/internal`; left are `@re-runes/react` itself, effects and the semantics.)
- Request-leak guard: writing to module-level state during server rendering throws in dev, warns in production.
- `$state.snapshot` output passes to a Server Action.

**Done when:** example app pages for each bullet pass Playwright in dev and production, webpack and Turbopack; a test shows two concurrent requests don't see each other's data in the guarded cases.

**Result (2026-12-08):** done. The guard throws in production too, instead of warning. With webpack, a Server Action's changes reach a Server Component only when the action is passed down from one, which is how Next.js bundles actions. Details in `DESIGN.md`, "Decisions from M7".

### M8 — Other bundlers

- Move the transform hookup to `unplugin`; `@re-runes/react/vite`, plus `/rollup`, `/esbuild`, `/rspack`, `/webpack` entries.
- `examples/vite/` (React + React Compiler).

**Done when:** the Vite example builds and its Playwright tests pass (same behaviour tests as Next.js where they apply); each other bundler has a smoke test that builds a tiny fixture.

**Result (2026-12-08):** done. Details and limits in DESIGN.md under "Decisions from M8".

### M9 — Developer experience and docs

- Review every error and warning message: says what happened, where, and how to fix it.
- Type tests (`expectTypeOf`) for all public types.
- Full documentation in `docs/` (Markdown), as thorough as the [Svelte docs on runes](https://svelte.dev/docs/svelte/what-are-runes), in our own words with React examples.
- One reference page per rune, covering every form of it, with runnable examples, when to use it and when not, pitfalls, and differences from Svelte:
  - What are runes?
  - `$state`: basics, deep state, `$state.raw`, `$state.snapshot`, passing state into functions, sharing state across modules, classes.
  - `$derived`: basics, `$derived.by`, how dependencies are tracked, destructuring, when updates propagate, overriding a derived value.
  - `$effect`: lifecycle and cleanup, how dependencies are tracked, `$effect.pre`, `$effect.root`, `$effect.tracking`, when not to use an effect.
  - `$inspect`.
  - `$props`, `$bindable`, `$host`: not provided, and what to write in React instead.
- Anything still in Phase 3 is marked "not supported yet" on its page, and the page is updated when it ships.
- Guides: getting started (Next.js, Vite), shared modules, Server Components, React Compiler, "coming from Svelte" (differences), "coming from Valtio/MobX", FAQ, known limits.
- README rewritten as the package front page.

**Done when:** every item in the list above has its page or section; a fresh Next.js app (`create-next-app`) works by following only the getting-started page; every code sample in the docs is checked by a test or the type checker.

**Result (2026-12-08):** done. The pages are in `docs/`; `packages/react/test/docs.test.ts` type-checks and compiles every sample and checks the links. A new `create-next-app` app worked by following the getting-started page, with the packed package, in `next dev` and `next start`. The Vite page was tried on 2026-12-09 on a new `create-vite` react-ts app (Vite 8.4, TypeScript 7, the published 0.5.0): `tsc -b` and `vite build` pass, and in `vite dev` the counter, the derived value and the shared cart update on click, with no console errors.

### M10 — Website

- A re-runes section on <https://pavlovt.github.io/>, at `/projects/re-runes/`, following the layout of the other projects there (repo `pavlovt/pavlovt.github.io`, branch `master`), and linked from the home page and navigation.
- Landing page: what re-runes is, a short example, install steps, links to the docs, GitHub and npm.
- The full documentation from M9, with a sidebar, syntax highlighting, links between pages, light and dark theme, and a layout that works on phones.
- The pages are generated from `docs/` in this repo by a script, so the docs are written in one place only.

**Done when:** the generated site, previewed locally, has every page from `docs/` with no broken links and is readable on a phone-sized screen; the user has approved it and it is live. npm and GitHub links work only after M11, so until then the site says "not released yet".

**Result (2026-12-08):** built and previewed. `npm run website -- <folder of pavlovt.github.io>` writes the section; the home-page card, navigation links and cover were added there by hand. **Live** at <https://pavlovt.github.io/projects/re-runes/> (checked 2026-12-09: the landing page and the docs pages answer, and "not released yet" is gone).

### M11 — Release 0.1

- `package.json` metadata, `files`, `sideEffects`, provenance.
- Versioning with Changesets, publish workflow in GitHub Actions (npm token as a repo secret, set up by the user).
- Check bundle size of the runtime and record it.
- Make the repo public and publish to npm (user's decision and action).

**Done when:** `npm pack` contents reviewed, install from the packed tarball works in both examples, the user has approved publishing.

**Result (2026-12-08):** prepared, **not published**. The tarball (`dist`, README, LICENSE, `package.json`; 135 kB packed) passed the tests of both examples when installed into them. Runtime, minified and gzipped, without React: 3.8 kB for a component with one `$state`, 6.3 kB with everything (6.9 kB after the later features, and 8.4 kB with `@re-runes/react/reactivity`). The publish workflow is started by hand; what is left for the user is in [RELEASING.md](RELEASING.md).

**Published:** 0.1.0 on 2026-12-08, and the repo is public. Since 0.1.1 it is published from GitHub Actions with npm trusted publishing, with provenance. `latest` on npm was 0.5.0 on 2026-12-09.

## Phase 3 — later

In rough priority order:

1. `$inspect` (dev-only). **Done (2026-12-08):** `$inspect(…)` and `.with(fn)`; `$inspect.trace` came later (see M19). In a component it logs when an effect would run, so that values from props and from state are never mixed; elsewhere right after the write.
2. Reactive `Map`, `Set`, `Date`, `URL` (Svelte's `svelte/reactivity`). **Done (2026-12-08):** `ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL` and `ReactiveURLSearchParams` from `@re-runes/react/reactivity`.
3. `$effect.tracking`. **Done (2026-12-08):** true while an effect or a derived runs, false in a component's own render.
4. Per-request stores for Next.js (provider or React `cache()`). **Done (2026-12-08):** `createContextStore(factory)` returns a provider and a hook; React `cache()` works for Server Components. Both are tested in the Next.js example with concurrent requests.
5. Writable `$derived` (Svelte 5.25+ allows overriding a derived value). **Done (2026-12-08):** variables declared with `let`, and class fields. In a component, a change of a prop that the derived uses resets it too.
6. ESLint plugin (e.g. flag snapshot mutation, factory calls in render). **Done (2026-12-08):** `@re-runes/react/eslint` with `no-factory-in-render`, `no-shared-call-in-render` and `no-snapshot-mutation`.

## Phase 4 — after 0.1 (proposed 2026-12-08)

In priority order. Each milestone ends in a minor version with a changeset, and adds its page or section to `docs/`, the row it changes in `docs/comparison.md`, and the line it removes from `docs/limits.md`.

### M12 — Shared state re-renders only what a component reads (spike first)

Today a change anywhere inside an exported object re-renders every component that uses it (DESIGN.md, "Decisions from the M2 prototype"). This is the main gap with MobX and Valtio.

Tracking reads at run time does not work here: React Compiler skips cached reads, which is why the hooks record dependencies themselves. So the transform chooses:

- For each module state a component uses, the transform collects the property paths read from it (`cart.owner.name` → `owner`, or `owner.name`, one level per spike result). It passes them as a third argument: `useModuleRune($$scope, cart, ['owner'])`.
- The hook subscribes to those keys only: the key's own signal, plus the deep version of its value when that is an object. Each `Meta` already has a deep version that goes up to its parents.
- What render gets stays the frozen snapshot of the whole object, so `===`, `memo` and React Compiler behave as now. Only the subscription narrows.
- Fall back to the whole object when the object escapes: passed whole to a function, a prop or JSX spread, read with a computed key, iterated (`Object.keys`, `for…of`, spread), or reached through a getter. The same rule applies to `useFactory` and context stores when what they return is state.

**Spike, go/no-go:** find out whether the fallback leaves enough cases narrow to be worth it (cart, todos and the example apps), and whether one key level is enough or paths need to go deeper. If too many real components fall back, record why in DESIGN.md and stop.

**Spike result (2026-12-08): go, one key level, for proxies and for class instances.**

- The runtime already has what the hook needs. A proxy keeps one signal per key (`Meta.props`, bumped on every write to that key), and each object below it has its own deep version. A class instance has one signal per rune field.
- Measured with a script over every component and hook in both examples and `packages/react/test/react/sources` that reads an exported `$state` object: 12 of 12 would narrow, and none falls back. Array reads (`todos.items.map`) are on a key of the object (`items`), so they narrow too.
- But every exported object there has a single key (`{ items }`, `{ names }`), because our own code follows the "split the state into several exports" advice. So narrowing would skip no render in this code, and the measured gain is zero. The gain is for stores with several keys, such as `$state({ user, theme, sidebarOpen })`, and for classes with several fields (`todoList.items` and `todoList.filter`), which Svelte 5 users write a lot. Class instances are subscribed as a whole today (`useShown` registers the instance's deep version), so the same narrowing should apply to their fields.
- Does not help: a list re-rendering when one item inside it changes (`todos.items` changes when one todo is toggled). `memo` rows still skip.
- Needs first: the transform and `packages/react/src/react/runes.ts` changes for plain calls, methods and nested getters (Known limits) to land, since they touch the same hooks.
- Add a test store with several keys and a class with several fields, so the tests show renders being skipped.

**Done when:** a component reading `cart.owner` does not re-render when `cart.items` changes, and one reading `list.filter` does not when `list.items` changes, with and without React Compiler; every fallback case has a fixture and a behaviour test that it still updates; the Next.js and Vite examples pass; `limits.md` and `comparison.md` ("What re-renders") are updated.

**Result (2026-12-08):** done, one key level, for proxies and for the `$state` fields of class instances. Not narrowed: what `useFactory` and context stores return, plain objects with getters, arrays, getters, methods, `$derived` fields and reactive built-ins, which follow the whole object as before. Reads in `on…` handlers do not count. Decisions in DESIGN.md under "Decisions from M12".

### M13 — `createSubscriber` and browser values (from `svelte/reactivity`)

- `createSubscriber(start)` in `@re-runes/react/reactivity`, as in Svelte: returns a function that, read in a derived, an effect or a component, starts `start(update)` while anything is listening and stops it after. It turns any outside source (an event, a WebSocket, another store) into something runes follow.
- Built on it: `MediaQuery` (`new MediaQuery('(min-width: 600px)').current`), and the values of `svelte/reactivity/window`: `innerWidth`, `innerHeight`, `outerWidth`, `outerHeight`, `scrollX`, `scrollY`, `screenLeft`, `screenTop`, `devicePixelRatio`, `online`.
- Server: each one takes a fallback value for server rendering, so hydration matches (Svelte's `MediaQuery(query, fallback)`).
- In a component, through the same hook path as the reactive collections, so React Compiler sees a new value.

**Done when:** unit tests show the outside listener added on first use and removed on last; behaviour tests with and without React Compiler; a page in each example with Playwright tests (resize, `matchMedia`); no hydration warning with a fallback.

**Result (2026-12-08):** done. `createSubscriber`, `MediaQuery` and `@re-runes/react/reactivity/window`; a `$state(new MediaQuery(…))` in a component works like the reactive built-ins. A `/browser` page in both examples passes in Vite dev and production and in all four Next.js modes. Decisions in DESIGN.md under "Decisions from M13".

### M14 — Persisted state

- `persisted(key, initial, options?)` from `@re-runes/react/reactivity`: `$state` kept in `localStorage` (or `sessionStorage`), written on change, updated from other tabs through the `storage` event (built on M13).
- Options: storage, `serialize`/`deserialize` (JSON by default), a version number with `migrate`.
- Server and hydration: render with `initial`, read storage after hydration, so no mismatch. Say on the page that the first paint shows `initial`.
- Replaces "by hand, with `$effect.root`" in `comparison.md`.

**Done when:** unit tests for write, read, other tabs, bad stored data and migration; Playwright tests in both examples covering a reload and a second tab.

**Result (2026-12-08):** done. `persisted`, `Persisted` and `PersistedOptions` in `@re-runes/react/reactivity`. Playwright tests (reload and a second tab) pass in the Vite example in dev and production and in all four Next.js modes. Decisions in DESIGN.md under "Decisions from M14".

### M15 — `getAbortSignal` (from Svelte 5.35)

- `getAbortSignal()` from `@re-runes/react`, called inside a `$derived` or `$effect`: an `AbortSignal` that aborts when that derived or effect runs again or is disposed. Elsewhere it throws, naming where it can be called.
- An effect's signal aborts before its cleanup runs; the StrictMode double run aborts the first one.

**Done when:** unit tests for re-run, dispose and StrictMode; the effect page in the docs shows `fetch` with it; a type test.

**Result (2026-12-08):** done. `getAbortSignal` from `@re-runes/react`, for `$effect`, `$effect.pre`, `$effect.root` and `$derived.by`. A component's `$derived` aborts when its inputs change, not at unmount. Decisions in DESIGN.md under "Decisions from M15".

### M16 — State in the URL (from SvelteKit)

SvelteKit's advice is to keep state that should survive a reload or reach server rendering (filters, sort order, a page number) in the URL's search params. re-runes can make that a plain variable.

- `searchParam(name, options?)` returns state that reads and writes one search param: `parse`/`serialize`, a default, `replace` or `push` history.
- Next.js: `@re-runes/react/next` gives a version that goes through the App Router (`useSearchParams`, `router.replace`), so server rendering and Server Components see the same value. Vite: a version on `history` and `popstate`, built on `ReactiveURL` and M13.
- **Design question for this milestone:** whether it is a factory used with `useFactory`, or a hook-like rune the transform knows; record it in DESIGN.md.

**Done when:** Playwright tests in both examples: change, reload, back and forward, server-rendered value in Next.js with webpack and Turbopack.

**Result (2026-12-08):** done. `searchParam` in `@re-runes/react/reactivity` for pages without a router, and `useSearchParam` in `@re-runes/react/next/navigation` for the App Router (a hook, with `set(value)`; the entry is separate because `@re-runes/react/next` imports Node modules). Playwright tests pass in the Vite example in dev and production and in all four Next.js modes, including the server-rendered HTML. Decisions in DESIGN.md under "Decisions from M16".

### M17 — State tied to a history entry (from SvelteKit snapshots)

SvelteKit's `snapshot` keeps state, such as a form being filled in or an open panel, with the history entry, in `sessionStorage`, so Back restores it.

- `$state` with a restore option, or a `snapshot({ capture, restore })` helper like SvelteKit's; decide which in the spike.
- **Spike first:** the Next.js App Router owns `history.state`. Find a key per history entry that survives Next.js navigation and a reload. If there is none that is reliable, stop and record why.

**Done when:** Playwright tests in both examples: fill a field, go to another page, go Back, the field is restored; also after a reload.

**Spike result (2026-12-08): go, with the Navigation API entry key.** `history.state` is replaced by Next.js and loses our keys; `navigation.currentEntry.key` survives `router.replace`, Next.js navigation, Back and a reload (Chromium only was measured). **Result:** done. `entryState(name, initial)` in `@re-runes/react/reactivity`, kept in `sessionStorage` under the entry key; plain state without the Navigation API. Playwright tests pass in the Vite example in dev and production and in all four Next.js modes. Decisions in DESIGN.md under "Decisions from M17".

### M18 — Browser devtools

- `devtools(state, { name })` from `@re-runes/react/devtools`: sends a snapshot of the state to the Redux DevTools extension on each change (batched), and applies a jump in time back to the state. Dev only; does nothing when the extension is absent.

**Done when:** unit tests with a stub of the extension's API; a manual check with the real extension recorded in the milestone result.

**Result (2026-12-08):** done, with one check missing. `devtools(state, { name })` in `@re-runes/react/devtools`: a snapshot per change, jumps, rollback, reset and commit applied back. The unit tests pass against a stub of the extension's API. **Checked with the real extension on 2026-12-09, in part.** In Chrome with Redux DevTools installed, on a new Vite app with the published 0.5.0, `devtools(cart, { name: 'cart' })` called `connect({ name: 'cart' })`, `init` with the state and `subscribe`, and each push to the cart called `send({ type: 'update items' }, state)` once, with no errors. **Not checked in a browser:** the panel itself (the list of entries, and a jump, rollback or reset made there), because the panel is browser UI that page automation cannot reach; the extension's standalone window cannot be opened either, since the browser tools refuse `chrome-extension://` URLs. **Checked against the extension's source on 2026-12-12** (reduxjs/redux-devtools, `main`): for an instance made with `connect`, a `DISPATCH` message reaches `subscribe` with the monitor's action as `payload` and `state` as JSON text, for `JUMP_TO_STATE` (the state at that index), `JUMP_TO_ACTION` (the state of that action) and `ROLLBACK` (the first, committed state); `COMMIT` and `RESET` carry no state (`nonReduxDispatch` in `packages/redux-devtools-app`, `connect` in `extension/src/pageScript/api`). That is what the stub in `packages/core/test/devtools.test.ts` sends and what `devtools` reads, so a click in the panel is expected to work, but it is not tried. Decisions in DESIGN.md under "Decisions from M18". **Checked by hand in the panel on 2026-12-18** (Chrome, Redux DevTools, `@re-runes/react` 0.11.4 from this repository in `examples/vite`, a `$state({ items, owner })` with `devtools(cart, { name: 'cart' })`): each push to `items` was listed as `update items`; a jump to the second entry set the page to the two items of that entry, and moving to the last entry set it back to three, with no entry added by the jump; `Commit` cleared the list and kept the page as it was. `Rollback` and `Reset` are not in the screenshots taken. One thing not explained: right after `Commit`, the State tab of the new `@@INIT` showed `undefined` (the code sends `init` with the snapshot, `packages/core/src/devtools.ts`); look at it if it can be repeated.

### M19 — `$inspect.trace`

**Result (2026-12-08):** done in another session, as part of "Lift known limits" (e20cad3), released in 0.2.0.

- As in Svelte: in a component, effect or derived, logs which state caused it to run again. For components, which state caused the re-render, which is the main question when debugging React.

**Done when:** fixture and behaviour tests; `limits.md` no longer lists it.

### M20 — Warn about silent gaps

`docs/limits.md` lists cases where a component does not update and nothing says so. Goal: a development warning that names the read and the fix.

**Spike result (2026-12-09): go for one detector; the rest is no-go.**

- **Detector (go):** while a runes component renders, record each read of a live proxy (`get` trap) and of a class `$state` field (`FieldSignal.get`). At the layout-effect commit, warn for each read that nothing in the scope's `seen` covers: the key's own signal, or the deep version of the object or of any object above it. It is a dev-only check; production is untouched.
- **Measured:** 0 warnings in the 650 React tests (4 projects: with and without React Compiler, hand-written and transformed), in the 23 Vite example tests in dev, and in the 56 Next.js example tests in dev (webpack and Turbopack). So no false positives in those. A control (an untransformed component under a runes parent reading shared state) stays stale and is warned.
- **Covers:** a component from a package or an untransformed file, rendered under a component with runes, that reads shared state; an instance that reaches a component through `useState`, `useRef` or a parent without runes.
- **Blind spot (no-go):** an untransformed component with no runes component rendering around it. `rendering` is set only by `useRuneScope`, so nothing says a render is running. React's own dispatcher (`ReactSharedInternals.H`) cannot replace it: in development it is also non-null while event handlers run, and it gave false positives in 10 of the 13 Vite tests that ran. No other reliable signal was found. Those cases stay in `limits.md`.
- **Already covered:** a factory or class that creates state while a runes component renders throws in development with a message that names `useFactory` (`instanceMeta`). A check of plain `state()` and `raw()` calls found nothing more, so it is not worth adding. It has the same blind spot.
- **Not examined:** a plain object changed after it was put into state (it cannot be seen at run time without freezing the user's object, which is too invasive; at most a lint rule for the literal case), a render prop given live state, a `$derived` that reads a `MediaQuery` only in a handler, and the useEffect deps loop of the Limits page.
- **For the build:** the spike attributed reads to the scope that began last. It needs one scope per render, and a test with StrictMode, Suspense and `startTransition`. The message needs wording; once per object and key. The prototype was a patch of about 190 lines to `packages/core/src/proxy.ts` and `packages/react/src/react/runes.ts`; it is not in the repo.

**Done when:** the warning exists with a test for each case it covers and a test that the cases above do not warn; the Vite and Next.js examples pass with the warning on; `limits.md` says which silent cases now warn and which still do not.

**Result (2026-12-09):** done, released as 0.6.0. The reads are recorded in `packages/core/src/proxy.ts` (the `get` trap and `FieldSignal.get`, development only) and checked in `packages/react/src/react/runes.ts` at the layout-effect commit. One session holds everything read from the first rune scope until the commit, and a read counts as followed if any scope of the session follows it, because a custom hook with runes is a scope of its own; this can miss a warning (a plain child that reads what its runes parent follows) but not give a false one. 9 tests in `packages/react/test/react/runes/silent-gaps.test.tsx`, with and without React Compiler; the Vite example (23 tests) and the Next.js example in dev with webpack and Turbopack (56 tests) ran with the warning captured and gave none. The warning is once for each state and key for the life of the page.

### Conformance with Svelte's rune samples

**Result (2026-12-08):** done. `packages/react/test/react/runes/svelte.test.tsx` ports 32 samples of Svelte's `runtime-runes` (state proxies, snapshots, deriveds, class fields) to React, with and without React Compiler. Samples that test Svelte's DOM, `bind:` or warnings are left out, and the header of the file lists them and each change made to a port. Two differences are documented: a cleanup reads a `$derived` as it is now, and a snapshot from render put into new state is a copy. The port also found a bug, fixed the same day: a plain object that holds itself, given to `$state` and rendered, overflowed the stack. Within one state tree, an object met again below itself now resolves to the proxy above it; two separate `$state` of one object stay independent.

### Released after M19

Not milestones of their own; details in [CHANGELOG.md](CHANGELOG.md).

- **0.4.1:** fix of the stack overflow for a self-holding plain object (see "Conformance").
- **0.4.2:** README banner, no code change.
- **0.5.0:** `batch(fn)` is exported; a component updates with what a method of an exported function reads (`useStore.getState()`); a cycle of effects is cut at the effect that writes. Property-based oracle tests of the graph came with it.

### Not planned

- **`await` in `$derived`** (Svelte 5.36): would map onto Suspense through `use()`, but overlaps the TanStack Query integration and needs its own design for transitions and server rendering. Revisit when users ask. Data loading itself is now `resource()`, see docs/resource.md (2026-12-18).
- **SvelteKit remote functions:** this is data loading, which Next.js Server Actions and TanStack Query already cover.
- **Undo history and MobX `reaction`:** done as a docs recipe, not a feature: [docs/recipes.md](docs/recipes.md) (2026-12-12). Both are a few lines with `$state.snapshot` and `untrack`, and `packages/react/test/react/runes/recipes.test.tsx` runs the recipes.

## Phase 5 — Vue and Angular (proposed 2026-12-12)

The aim is one way of writing state, `$state`, `$derived` and `$effect`, across React, Vue and Angular. Vue and Angular already have signals, so the case for each is Svelte's syntax, state that is deep (a proxy) and shared between components, and the same code in all three. The estimate, from reading the code: the split about 2–3 days, Vue 2–3 weeks, Angular 4–6 weeks with a high risk in its build.

Two rules for the phase:

- Each framework is a **spike first, with a go/no-go** (as in Phase 1): what could stop it is proved before the package is built.
- Every package is public. `@re-runes/react` keeps its name, its `exports` map and its version line.

### M21 — Split into packages

A repo that holds `@re-runes/core`, `@re-runes/react` and, later, `@re-runes/vue` and `@re-runes/angular`, with no change for users of `@re-runes/react`.

**What the code looks like (2026-12-12).** `src/core/` is almost free of React already. Two things tie it: [guard.ts](src/core/guard.ts) imports `cache` from `react` (it tells whether a server request is rendering), and [helpers.ts](src/core/helpers.ts) imports the type `StateRune` from `react/runes`. The rest is injected already (`setHydrating`, `setRenderCheck`, `setWriteRenderCheck`, `setServerRenderCheck`). `reactivity.ts`, `subscriber.ts`, `persisted.ts`, `window.ts`, `search-params.ts` and `devtools.ts` import only `core/`. About 18 test files test only core (counted from their imports).

**Layout:**

```
package.json      private workspace root (workspaces: packages/*), shared devDependencies and scripts
packages/core/    @re-runes/core: src/core, reactivity, subscriber, persisted, window, search-params, devtools, and their tests
packages/react/   @re-runes/react: the rest of src/ and test/, tsup, vitest and tsconfig
examples/, docs/, DESIGN.md, ROADMAP.md, scripts/   stay at the root until M26
```

`@re-runes/core` has the entries `.` (graph, proxy, owner, inspect, helpers: what a framework package builds on, with no promise of stability), `./reactivity`, `./reactivity/window` and `./devtools`. It has its own `tsup` build (ESM and CJS) and no dependency on any framework. `@re-runes/react` depends on it, does not bundle it, and its `./reactivity`, `./reactivity/window` and `./devtools` entries become re-exports, so the `exports` map and every import path stay as they are.

**Steps.** Each ends with `build`, `test` and `typecheck` passing, with the same number of test files and tests as the baseline; a failing step stops the milestone. Each is one commit (not pushed).

0. **Baseline.** Record the counts of test files and tests, the `npm pack --dry-run` file list, and the exported names of every entry in `dist`. Start from a clean tree: other sessions edit DESIGN.md and ROADMAP.md.
1. **Free core of React, in place.** `guard.ts` gets `setRequestProbe(fn)`, and the React package registers `() => { const p = cache(() => ({})); return p() === p(); }`. `StateRune` moves into core. Then `grep "from 'react'" src/core` finds nothing.
2. **React moves to `packages/react`**, with `git mv` to keep history, under a new private root `package.json` with workspaces and a new `package-lock.json`. Fix what the move breaks: the examples' `file:../..` (to `file:../../packages/react`) and their refresh scripts, the docs path in `test/docs.test.ts`, the paths in `tsconfig.json`, `vitest.config.ts` and `tsup.config.ts`.
3. **Extract `packages/core`**: `git mv` of the files and their tests, a `vitest.config.ts` for them (node, `--expose-gc`), a `tsup` config, an `exports` map, the three re-export entries in react, and a core test that scans its source for `from 'react'`. Compare with the baseline: the same entries and the same exported names.
4. **CI, release and changesets.** `ci.yml` installs from the root and builds and tests per package; the Next, Vite and TanStack jobs keep their steps with new paths. `release.yml` publishes both packages and pushes a tag for each. `.changeset/config.json` puts the packages in one `fixed` group, so they share one version (core joins at react's current one). `RELEASING.md`: the steps for a new package.
5. **Paths and notes.** The `src/...` paths in DESIGN.md and ROADMAP.md, a "Repo layout" section in DESIGN.md.
6. **Version.** A patch bump with a changeset saying that nothing changes for users, and that react now depends on `@re-runes/core`. The tarball of `@re-runes/react` must list the same files and `exports` as before.

**Risks:**

- `package.json` has `"sideEffects": false`, and `guard.ts` warns that a bundler can drop a module that is only passed through. The registration of the probe in step 1 must survive that. If it does not, put the file in `sideEffects`, or pass the probe explicitly where `index.server` and `internal.server` call into core. Covered by `server.test.ts`, `guard.test.ts`, `bundlers/leak-guard.test.ts` and the Next example's build test.
- A new package on npm: trusted publishing (see RELEASING.md) can be set up only for a package that exists, so its first version is published by the user by hand. I do not publish.
- Steps 2 and 3 move many files: no other session may change `src/` or `test/` meanwhile.

**Not in this milestone:** splitting the transform (M22 decides it with a second user in hand), any Vue or Angular code, moving `docs/`.

**Done when:** the six steps pass; `npm pack` of both packages reviewed; the tarballs install into both examples and their tests pass; the Vite example's Playwright tests pass locally and all CI jobs pass; the user has set up `@re-runes/core` on npm and approved publishing.

**Result (2026-12-12):** done, **not published**. The steps are as written, in four commits, with these differences:

- **Step 1.** A bundler skipped `internal.server`, which only passes names on, and with it the call that registers the request check; `leak-guard.test.ts` failed, as the risk said it could. Fix: `src/react/request.ts` has `serverRenderCheck()`, each entry that can create state calls it at the top of its module, and those entries are listed under `sideEffects` in `package.json`. The test builds with that list and checks that it matches the entries that call it. The shipped `dist` was also bundled with rspack in production mode and refuses the write.
- **Step 3.** Core's index exports `effect` (the one with an owner) and `graphEffect` (the graph's own), since both modules had one; `readParam` and `writeParam` are exported for `next/navigation`. The react tests that need core's source read it through aliases in `vitest.config.ts` and `paths` in `tsconfig.json`, so they do not need it built.
- **Step 4.** The Publish workflow publishes each package whose version is not on npm; `RELEASING.md` has a "A new package" section.
- **Version.** 0.6.4 for both packages.

**Checked:** 143 test files and 1594 tests (2 expected failures), as before the split: 18 files in core, 125 in react. The exports map of `@re-runes/react` and the names each entry exports are the same as before, and its tarball lists the same files (only type chunks that moved to core are gone). The Vite example passes 49 of 49 and the Next.js example 108 of 108 (Turbopack and webpack, dev and production) against the packages in `packages/`. Not checked: CI on GitHub, and `npm publish` of either package.

**Left for the user:** publish `@re-runes/core` once by hand and set up its trusted publisher (see RELEASING.md), then publish 0.6.4 of both.

**Update (2026-12-18):** published since. npm has `@re-runes/core` 0.7.9 and `@re-runes/react` 0.7.10.

### M22 — Vue spike (go/no-go)

Vue runs a component's setup once and has `ref`, `reactive`, `computed` and `watchEffect`, so none of React's problems (snapshots, hook rules, render mode) exist. The question is whether the Svelte syntax can be rewritten reliably and how our shared state reaches Vue's tracking.

Find out:

- **The rewrite.** In `<script setup>` of a `.vue` file and in `*.rune.ts` files: `$state` to `ref` or `reactive`, `$state.raw` to `shallowRef`, `$derived` to `computed`, `$effect` to `watchEffect` (and `onScopeDispose` for cleanup), `$state.snapshot` to a copy of `toRaw`. Reads and writes of an assigned `let` get `.value`. Vue's own Reactivity Transform (`$ref`) did this and was removed in 3.4; Vue Macros still has one, so look at how it handles a `.vue` file before the SFC compiler (a plugin before `@vitejs/plugin-vue`, working on the text of the script block).
- **Templates.** Whether `{{ count }}` and `@click="count++"` work on a transformed `let` (the template compiler knows a `let` of `<script setup>` as a possible ref); also destructuring from `defineProps` and `v-model` on state.
- **Which reactivity.** The design question: values built on core's graph (`persisted`, `searchParam`, `MediaQuery`, `ReactiveDate`, `ReactiveURL`, and the proxies) are invisible to Vue's tracking. Decide between (a) a bridge that makes each core signal readable by Vue (a `customRef` that subscribes while Vue tracks it), (b) the graph backed by Vue's `ref` and effect through a small interface in core, or (c) Vue's own versions of these classes, with `reactive(new Map())` for the ones Vue has natively. Measure the cost of each for the 10 most used entries, and record the decision in DESIGN.md.
- **The transform.** How much of [transform/index.ts](src/transform/index.ts) a Vue emitter would reuse: parsing, finding runes, the errors, class fields. Split it into shared analysis and per-framework output if (and only if) at least half of what the Vue emitter needs is shared. Where the shared half lives (a `@re-runes/compiler` package, or a directory of core) is decided here.
- **Classes, SSR and Vue devtools.** Class fields with accessors on a `ref`; Nuxt-style server rendering with the request guard (M21 step 1); that Vue devtools shows the state.

**Done when:** a throwaway `<script setup>` counter, a todo list with a shared `*.rune.ts` store, and one class, running under Vite in dev and production; the answer to each question above in this milestone's result, with go or no-go; if go, the plan of M23 revised with what the spike found.

**Result (2026-12-12): go.** The prototype was in `spikes/vue` (removed from the tree; it is in the history at commit 10215e4 and earlier) (Vue 3.5.47, Vite 8.4.2, `@vitejs/plugin-vue` 6.1.1); it is not a package, and M23 replaces it. Decisions in DESIGN.md under "Decisions from M22".

- **The rewrite works.** 15 checks in a real browser pass in dev and in a production build, with no console warning: `$derived`, `$derived.by` and `$effect` with cleanup in `<script setup>`; a write from the template (`count = 0`); `v-model` on `$state`, also through a child; `$derived` from a prop and from destructured `defineProps`; a cart in a `*.rune.ts` file with a getter, a module-private assigned `$state` and an `$effect.root`; a class with `$state`, `$state.raw` and `$derived` fields, written from a template, in an array that a `$derived` filters. The rewrite is about 230 lines of Babel.
- **What the spike found about the rewrite.** A template can assign (`v-model`, `@click="n++"`), which the script cannot see, so in a component a `let` is always a `ref` (a `const` object is `reactive`); in a rune file "assigned in this file" decides, as in React. Handles must be `const`, or the template compiler refuses `v-model`. A class instance with rune fields must be `markRaw`: `reactive([...])` wraps it in a proxy that cannot reach private fields. `untrack` is `pauseTracking`/`resetTracking` from `@vue/reactivity` (public, tested); `batch` is not needed, Vue's scheduler batches. `$effect` is `watchEffect` with `flush: 'post'`, `$effect.pre` is `'pre'`.
- **Which reactivity: (a), the bridge, for what is built on core's graph.** Tested with `MediaQuery` and `ReactiveDate`: a change reaches the Vue template. Vue gives no hook for "the last one that read it is gone", and a read during render has no scope or instance, so a subscription made when read leaked (listeners 1, then 2 after a remount). Tied to the scope that was current when the object was made (in `setup`), it is released at unmount (0, then 1 after a remount). It lasts as long as its owner, where Svelte's lasts as long as something reads it; an object made at module level lasts for ever. `ReactiveMap` and `ReactiveSet` become `reactive(new Map())` and `reactive(new Set())`. `ReactiveURL` and `ReactiveURLSearchParams`, `persisted`, `searchParam` and the window values were not tried, and are expected to follow `MediaQuery` and `ReactiveDate`: a generic wrapper that reads through the bridge, about 60 lines plus a line or two per class. Rejected: (b), a graph backed by Vue's reactivity (a rewrite of batch, owners, abort signals and the guard for nothing a user sees), and compiling `$state` to core signals with a bridge in every template, as React does (two reactivity systems on the main path, `watch` on state would not work, devtools would show opaque refs).
- **Lost: the request guard.** `reactive` has no write hook, so "module state changed while rendering on the server" cannot be refused. Server rendering twice showed the second request with the first one's items (1, then 2). A component's `$effect` does not run on the server; an `$effect.root` in a rune file runs at import, as in React. To do in M23: the limit in the docs, a per-request store (provide/inject) as `createContextStore` is for React, and `setHydrating` around the mount of a server-rendered app.
- **The transform: not split.** In `transform/index.ts` the `Transform` class is 1,621 of 2,273 lines. What a Vue emitter could take from it is the class-field analysis (`findField`, `checkField`, `checkDerivedField`, `privateUses`: about 230 lines, with an emitter of its own), the finding and checking of runes (about 100) and helpers (about 80). The Vue emitter is about 230 lines, and at most about 100 of them would be shared: well under half, and it would mean taking apart a class that React's tests depend on. So `packages/vue` gets its own transform and there is no `@re-runes/compiler`. Angular is class-based and needs the class-field analysis; split it then, with two users (M24).
- **Not checked.** Vue devtools (the extension): `ref`, `reactive` and `computed` in `<script setup>` are plain Vue handles and it shows them, but accessors on a class prototype probably show as nothing; check in M23. Source maps (the spike replaces the script block without one), `vue-tsc` on the templates, webpack and `vue-cli`, Nuxt, HMR.
- **Known gaps of the prototype,** for M23: a type-only field declaration (`n: number;`) hides the accessors (React's `shadows`); an assigned `export let` is not refused; writable `$derived`; `getAbortSignal`; `$inspect`.

### M23 — `@re-runes/vue`

Built after a go from M22, in `packages/vue`. Its pieces are named by the spike; expected:

- The runes as Vue's types (`$state` and the rest from `@re-runes/vue`, with real types, as in React), and the errors for a file that was not compiled.
- The transform for `.vue` and `*.rune.ts`, with the Vite plugin (`@re-runes/vue/vite`) and the ESLint rules that apply (the React ones about hooks and snapshots do not).
- Its own transform (from the `spikes/vue` prototype, with source maps and the gaps listed in M22), in `packages/vue`: no shared compiler package.
- Shared state in `*.rune.ts` files; `ReactiveMap` and `ReactiveSet` as `reactive(new Map())` and `reactive(new Set())`; `ReactiveDate`, `ReactiveURL`, `ReactiveURLSearchParams`, `persisted`, `searchParam`, `MediaQuery`, `createSubscriber` and the window values through the bridge to `@re-runes/core`, which lasts as long as its owner (M22). Try the three the spike did not.
- Server rendering: a per-request store, `setHydrating` around `app.mount`, and the missing request guard in the docs. Check Vue devtools and `vue-tsc`.
- A Vue example in `examples/vue` with Playwright tests (dev and production), the counter, todos, a shared store, a class, `persisted` and a reload, and a CI job.
- Tests: the conformance samples of Svelte's rune tests that apply (as in "Conformance with Svelte's rune samples"), transform fixtures, and behaviour tests on transformed source.
- Docs in the repo's `docs/` structure (see M26): getting started, what differs from `ref` and `reactive`, coming from Vue's reactivity, limits.

**Done when:** the example's tests pass in CI; the package is in the `fixed` group with a changeset; `npm pack` reviewed; a clean install from the tarball into a new Vue app works; the user has set up the package on npm and approved publishing.

**Result (2026-12-12): built, not yet published.** `packages/vue` is `@re-runes/vue` 0.7.0, with `@re-runes/core` and `@re-runes/react` raised to 0.7.0 beside it (the `fixed` group). The `fixed` glob `@re-runes/*` already holds it; the version and the three changelogs are written by hand, as for 0.6.4, not through a changeset.

- **What is in it.** The runes with real types and an error that says how to fix a file that was not compiled; the transform (`transform.ts`, magic-string edits with a source map) for `<script setup>`, `*.rune.ts` and any file that imports the package; the Vite plugin; `@re-runes/vue/internal` (runtime of generated code); `/reactivity` and `/reactivity/window` (Vue's own collections, the rest through the bridge in `bridge.ts`); `createContextStore` and a `hydration` plugin for `app.use`. The gaps listed by M22 are closed: type-only field shadows, assigned `export let` (refused), writable `$derived`, `getAbortSignal`, `$inspect`. The plugin returns its own `ReRunesPlugin` type, not Vite's `Plugin`: with two copies of Vite's types in a monorepo the two were "not comparable" (stack depth) in the example.
- **Found while building.** (1) Hydration: a bridged value read during hydration started its core listener before the fallback was noted, so the real value never came. The bridge now remembers what was read while hydrating, and `hydration` bumps those after the mount (test: a `MediaQuery` that is true shows the server's false, then true, with no mismatch warning). (2) `vue-tsc` takes a `let` with a literal (`let a = $state(true)`) for a constant of that literal in a template, as it does for a plain `let a = true`: the docs say to write `$state<boolean>(true)`. (3) `@re-runes/vue/internal` needs `@vue/reactivity` (`pauseTracking` for `untrack`), so it is a peer dependency, which `vue` brings.
- **Checks that ran.** `npm run build`, `npm run typecheck` and `npm test` at the root: core, react (125 files, 1261 tests) and vue (5 files, 49 tests: transform output and errors, components in jsdom with `@vue/test-utils`, effects, abort signal, `untrack`, writable derived, snapshot, `$inspect`, every reactive built-in, hydration, the Vite plugin). `examples/vue`: `vue-tsc` and 6 Playwright tests, dev and production (counter, cart module, class list, `v-model` through a child, `MediaQuery` and window width on resize, `ReactiveDate`, `ReactiveMap`, `persisted` over a reload, `searchParam`, listeners released when a component goes and again made when it returns, no console errors or warnings). A clean install of the packed `core` and `vue` tarballs into a new Vite and Vue app: `vue-tsc` and `vite build` pass. The CI job `vue` is written and has not run.
- **Update (2026-12-18):** the conformance port is done: `packages/vue/test/svelte.test.ts` runs the same 32 samples as React's port (components are render functions in `test/sources/svelte.rune.ts`). It found a bug in the shared compiler, fixed (`this.#count = $state(0)` in a constructor was left uncompiled, in Vue and Angular; a changeset for `@re-runes/transform`), and two differences, now in the README: two `$state` of one object are one state (Vue's `reactive`), and `$effect.pre` is batched. `$state.snapshot` did not track in Vue and now does (a changeset for `@re-runes/vue`). A class with a public rune field `n` and a private `#n` is refused (sample class-state-public-private renamed its private field). 
- **Not done.** ESLint rules (none of the React ones apply, and no Vue-specific rule was found to be needed); the docs in `docs/` (a README only; the structure is M26); the Vue devtools extension (accessors on a class prototype may show as nothing); source maps were produced and are not yet checked in a browser; a real server render with the package (M22 did it with the prototype; here only hydration in jsdom); Nuxt, webpack and HMR.
- **For the user.** `@re-runes/core` and `@re-runes/vue` do not exist on npm: publish them once by hand and set up the trusted publisher (RELEASING.md, "A new package"), then `0.7.0` of all three. Nothing was published or pushed.
- **Update (2026-12-18):** published since. npm has `@re-runes/vue` 0.7.0.
- **Update 2 (2026-12-18), what was left of "Not done":** `$effect.tracking()` works in Angular (`getActiveConsumer`; true in a computed, an effect and a template; a `tracking` option in the compiler's `Target`, so Vue still refuses it; changeset for angular and transform). Checked in a fresh `ng new` app (Angular 22, zoneless; packed tarballs in `D:\work\re-runes-trials\ng-fresh`): `ng add` maps `application`, `dev-server` and `unit-test`; a rune field as the target of `[(value)]` on a `model()`; `@defer (on timer)` reading runes; a signal form (the model has to be a `signal`, a rune is not a `WritableSignal`); `ng extract-i18n` (unwrapped, it works) and a build with `localize`; `ng test` (Vitest). Zone.js, NgModules and a real `ng add` were already covered by the trials (Zitadel console, Super Productivity). A component test (`test/components.test.ts`) covers a two-way binding to a rune field and `@defer` in the package's own suite (`model()` itself needs AOT: not in vitest's JIT). **Left as limits, with the reason in `docs/angular-limits.md`:** the webpack builders (move to `@angular/build`), parallel compilation (needs the worker to load the patch; 27 s against 21 s and 69 s against 39 s measured), source maps to TypeScript (the hook reads text, a map cannot travel with it), `$inspect.trace`, `entryState` and the DevTools bridge (they read core's graph, and Angular's own signals have no such hook), no ESLint rule (none apply).

### M24 — Angular spike (go/no-go)

Angular has signals (`signal`, `computed`, `effect`) but flat ones, templates read them as `count()`, and its compiler is its own pipeline. The build is what could stop this: do this spike first, and keep to a day or two for that question before the rest.

Find out, in this order:

1. **A way in to the build (decides go or no-go).** Whether a source transform can run before Angular's compiler in the Angular CLI: the esbuild-based `application` builder (does it accept a plugin that sees `.ts` files before its own?), the webpack-based builder (`@ngtools/webpack` takes TypeScript `before` transformers), or a custom builder. If there is no way that works with `ng serve` and `ng build` without patching Angular, stop and record why.
2. **The rewrite.** A class field `count = $state(0)` as a private signal with `get` and `set`, so that `{{ count }}` in a template is tracked by Angular itself (the existing class transform of M6 already makes this shape); `$derived` fields as `computed`, `$effect` as `effect()` in a field initializer or the constructor (an injection context), and cleanup.
3. **Deep and shared state.** Angular's signals are not deep, so `$state({ items: [] })` and the state of `*.rune.ts` files need our proxy; same design question as in M22 (a bridge from core's graph to Angular's reactive context, for instance a version signal that our graph bumps, or the graph backed by Angular's signals through `@angular/core/primitives/signals`, which is semi-public).
4. **Change detection and server rendering.** Zoneless and `OnPush` components; Angular's SSR and hydration with the request guard; `@Component` decorators and AOT with the rewritten fields; `inject()` in a shared module.

**Done when:** an Angular counter, a todo list with a shared rune store, and one class, running in `ng serve` and in a production build; the answer to each question above with go or no-go; if go, M25 revised with what the spike found.

**Result (2026-12-12): go.** The prototype was in `spikes/angular` (removed from the tree; it is in the history at commit 10215e4 and earlier) (Angular 22.3.1, `@angular/build` 22.3.1, TypeScript 6.0); it is not a package, and M25 replaces it. Decisions in DESIGN.md under "Decisions from M24". The browser checks (14 at first; 17 with a service with rune fields, an `input()` signal in a `$derived`, and a write to the service from a template) pass in `ng serve` (the first 14 also after a rebuild) and the first 14 in a production build and in a server-rendered, hydrated one, with no console errors: `$state`, `$derived`, `$derived.by`, `$effect` (sets the title after render), a class with `this.n = $state(n)`, a list of class instances, a cart with a getter over deep state and a module-private `$state`, an `$effect.root` in a rune file.

1. **A way in to the build: yes.** Not through esbuild plugins: the application builder puts the plugins it is given (`plugins` of `buildApplication`, `codePlugins` of the dev server) after its own compiler plugin, and that one reads every `.ts` file through TypeScript's program, so no plugin sees the source first. What works is a **wrapper builder** (`buildApplication` and `executeDevServerBuilder` are exported by `@angular/build`, and the dev server accepts a build target that uses a wrapper) that patches `ts.sys.readFile` of the app's own `typescript`, so the transform runs on what Angular's compiler reads. It must run in the thread of the builder: Angular compiles in a worker by default, so the wrapper sets `NG_BUILD_PARALLEL_TS=0` (an environment variable that `@angular/build` reads; undocumented in the guides, in the code). It works for `ng build`, `ng serve` with watch and HMR, the server bundle and prerendering. The user changes two builder names in `angular.json` (an `ng add` schematic can do it). Costs: a TypeScript object is patched, not Angular's code; a mistake in a file cannot be thrown from `readFile` (TypeScript takes the file for missing, "has no exports"), so the wrapper keeps it, reads the file untransformed and fails the build with the message, location and code frame; type errors in the transformed text show positions of that text; no source map reaches TypeScript (the debugger shows the transformed text, the lines mostly the same since edits are inline). `ng add @angular/ssr` cannot read a project with another builder name.
2. **The rewrite: the Vue transform, nearly as it is.** A handle with `.value` over an Angular `signal`, so a class field `count = $state(0)` becomes a private handle with a getter and setter, and `{{ count }}` is tracked by Angular itself. `$derived` is `computed`, an assigned one is `linkedSignal`; `$effect` is `afterRenderEffect` (browser only, after the DOM is updated, with the abort signal and cleanup), `$effect.pre` is `effect`, `$effect.root` runs effects on `createWatch` from `@angular/core/primitives/signals` (semi-public) so that it needs no injector at import. The spike's copy of the transform differs from Vue's by names, one import module for the generated code, and one fix that Vue did not need because nothing type-checks its output: a declared type (`log: string[] = $state([])`) is moved from the private handle to the accessors and given to the helper as a type argument. `inject()` in a field initializer works as usual; `$effect` goes in the constructor or a field initializer.
3. **Deep and shared state: core's proxy, followed through one signal per root.** `proxyVersion` of core's proxy changes when anything in or below it changes; one `graphEffect` per root bumps an Angular `signal`, and every read through the wrapping proxy reads it. Reads are coarse (a binding that read part of a tree is re-run when any of it changes, which in a zoneless or `OnPush` app only re-runs template functions). The effect stops with the `DestroyRef` of the injection context that made the state, and never for module state. Everything else is native signals, so `$derived` over a rune class, `input()` and service fields need no bridge. Not the other option (core's graph backed by Angular's signals): not needed.
4. **Change detection, server rendering, AOT.** Zoneless and `OnPush` work (the spike app is both); AOT is what `ng build` does, and it type-checks the transformed text. Server rendering and hydration work: the HTML has the state, `$effect` does not run on the server, the page hydrates with no warning. **The request guard works too, unlike Vue**: module state written during a request leaked into the next (3, 4, 5 items on three requests); with `provideRunesServer()` in the server config (an environment initializer that does `AsyncLocalStorage.enterWith`, read by core's `setServerRenderCheck`) and `created`/`checkWrite` of core in the handle, both a write to a module `$state` object and one to a module-level handle fail the request with the usual message. A service with `providedIn: 'root'` and rune fields is a store per request, as `createContextStore` is for React.
- **Not tried.** Apps with `zone.js`; `model()`, signal forms, `@defer`, lazy routes, NgModules, i18n; the webpack builder; `ng test`, `ng extract-i18n` and other builders (each would need its wrapper); keeping parallel compilation (a worker with the same patch, through `NODE_OPTIONS`); the speed of a big app without it; Nx; the Angular language service and ESLint; AsyncLocalStorage across every await in a request (the initializer runs first in the request, which is enough for the test).
- **Recommendation for M25.** The transform of M23 is about 90% of what Angular needs, so M25 should not copy it a second time: make it one workspace package that takes the names (the package, the module of generated code, the handle helpers), as M22 left open ("class-field analysis split later with Angular"). Decide that first in M25.

### M25 — `@re-runes/angular`

Built after a go from M24, in `packages/angular`, in the same shape as M23. Revised by the spike:

- **First: one transform for Vue and Angular.** Move `packages/vue/src/transform.ts` (with its errors and interop) to a private workspace package that both bundle, parametrized by the package name, the module the generated code imports from and the helper names. The Vue tests must pass unchanged. Add the declared-type fix from the spike (move a field's type to its accessors, and give it to the helper as a type argument), which is right for Vue too.
- **The builders**: `@re-runes/angular/builder` with `application` and `dev-server` wrappers (schemas copied from `@angular/build`, or re-exported), the `readFile` patch with `NG_BUILD_PARALLEL_TS=0`, mistakes reported as failed builds with location and frame, no noise from prerender after one. Try keeping parallel compilation, `ng test` (the unit-test builder) and `ng extract-i18n`; an `ng add` schematic that changes the builder names.
- **The runtime** as in the spike (handles over signals, `linkedSignal`, `afterRenderEffect`, `createWatch` for roots, deep state through core's proxy and `proxyVersion`), the runes and their types, `@re-runes/angular/reactivity` and `/reactivity/window` (ReactiveMap and ReactiveSet through core with the bridge, ReactiveDate, URL, `persisted`, `searchParam`, `MediaQuery`, window values), `provideRunesServer()` (the request guard) and the hydration flag as in Vue.
- The ESLint rules that apply (probably none), an example in `examples/angular` with Playwright tests (dev and production, and a server-rendered run with the leak test) and a CI job, tests (transform fixtures, behaviour tests, the builder against a small app), docs, the `fixed` group.

**Done when:** as in M23, with a clean install into a new Angular app (`ng new`) and `ng build` of it.

**Result (2026-12-12): built, not yet published.** `packages/angular` is `@re-runes/angular` 0.7.0 and `packages/transform` is `@re-runes/transform` 0.7.0, both with the rest of the `fixed` group at 0.7.0. All packages are public: the shared compiler is a published package, not a bundled private one (the spike recommended private; the user asked for public).

- **What is in it.** `@re-runes/transform`: the compiler of M23, taking a `Target` (package, runtime module, framework name, an optional external module for the handle helpers, `markRaw`), plus the declared-type fix (a field's `: T` goes to the accessors and to the helper as a type argument). `@re-runes/vue` is now a thin wrapper over it, with its tests unchanged. `@re-runes/angular`: the runes and their types, the runtime (`/internal`), `/reactivity` and `/reactivity/window`, `provideRunes()`, `@re-runes/angular/server` (`provideRunesServer()`, the request guard), the builders `@re-runes/angular:application` and `:dev-server` (schemas copied from `@angular/build` at build time) and an `ng add` schematic that renames the two builders in `angular.json`.
- **Found while building.** (1) The wrapper must load `@angular/build` from the workspace root: from a symlinked package it found another copy of `typescript`, the patch did not reach the one Angular used, and the transform was silently not applied (the symptom was NG8118 on a `$derived`). (2) Two copies of `@angular/core` through symlinked workspace packages gave NG0203, so the example sets `preserveSymlinks`; a real install has no symlinks and does not need it (checked, see below). (3) The bridges of Vue and Angular started core listeners while rendering on the server ("window is not defined"): `bridgeRead` now returns the plain read when core says it is on the server. (4) Core's `snapshot` does not follow a Map or a Set, so the bridge of `ReactiveMap` and `ReactiveSet` reads a representative of the entries. (5) A write refused by the guard ends as a 404 or another status of 400 or more in Angular, not always 500; the test checks `>= 400` and that nothing leaks.
- **Checks that ran.** `npm run build`, `npm run typecheck` and `npm test` at the root, five packages: angular 4 files, 31 tests (runtime, built-ins, builders with a fake loader, transform), core 333, react 1261 (125 files), transform 6, vue 49. `examples/angular`: 4 Playwright tests in dev and production (8 runs): runes in components, classes, services and rune files; the built-ins and window values with hydration; a server render without effects and without state shared between requests; the guard. `npm pack` reviewed for `transform` and `angular`. The tarballs of `core`, `transform` and `angular` installed into a copy of the example (not the symlinks, no `preserveSymlinks`): `ng build` passes and the bundle holds the compiled runes. The CI job `angular` is written and has not run on GitHub.
- **Not done.** `ng new` of a fresh app (the copy of the example stood in for it); `ng add` run for real (the schematic is tested as a function); `ng test`, `ng extract-i18n` and the webpack builders; apps with zone.js, `model()`, signal forms, `@defer`, i18n; keeping parallel compilation; source maps to TypeScript; `$effect.tracking`, `$inspect.trace`, `entryState` and devtools; ESLint rules (none seem to apply); docs beyond the READMEs (M26).
- **For the user.** `@re-runes/core`, `@re-runes/transform`, `@re-runes/vue` and `@re-runes/angular` do not exist on npm: publish them once by hand in that order (a package needs its dependencies on the registry before an install works) and set up the trusted publisher for each (RELEASING.md, "A new package"), then `0.7.0` of all five. Nothing was published or pushed.
- **Update (2026-12-18):** published since. npm has `@re-runes/core` 0.7.9, `@re-runes/react` 0.7.10, `@re-runes/transform` 0.7.1, `@re-runes/vue` 0.7.0 and `@re-runes/angular` 0.7.0. `ng test` is no longer open: `@re-runes/angular` 0.8.0 (a52a65d, in the repo, not yet on npm) adds the `karma` and `unit-test` builders, and `ng add` maps them. The rest of "Not done" stands.

### M26 — Docs and website for three frameworks

After M23, so that there are two frameworks to organize for. The docs now describe React.

- Decide the layout: one `docs/` with a section per framework, or `docs/` inside each package. Decide the website's pages and its navigation, and change `scripts/website.mjs` to match.
- A root README that says what re-runes is across frameworks and links to each package, and a README in each package (the one npm shows).
- `docs/comparison.md` and `docs/what-are-runes.md`: the framework-independent parts once, the rest per framework.
- Move the examples and `docs/` if the layout says so; fix every link (the website script fails on a broken one).

**Done when:** `npm run website` passes with no broken link and the generated pages are reviewed; each package's README is right on npm's page for it.

**Result (2026-12-12): done in the repo; the website is generated and checked, not published.**

- **Layout: one `docs/`, flat, a section per framework in its index.** The React pages keep their names, because published READMEs and links point at them (a move would break 0.6.x's links on npm). New pages are prefixed: `vue-getting-started`, `vue-coming-from-ref-reactive`, `vue-server-rendering`, `vue-limits`, `angular-getting-started`, `angular-coming-from-signals`, `angular-server-rendering`, `angular-limits`, and `frameworks.md` (what is the same, what differs, in one table). `docs/README.md` is the index and the website's sidebar: Choose a framework, React, Vue, Angular, Migrations, Reference. `what-are-runes`, `comparison`, `reactivity`, `faq` and `limits` say at the top that they are written for React and point to the other pages; the reactive built-ins are the same classes under `@re-runes/vue/reactivity` and `@re-runes/angular/reactivity`.
- **READMEs.** The root README covers all three (table of packages, a counter each, shared state, links). `packages/react/README.md` is now its own tracked file for React only, with links that work on npm (it was copied from the root by `prepack`, with relative links that npm resolves against the package folder; `prepack` copies only `LICENSE` now). The Vue and Angular READMEs link to their pages.
- **Website.** `scripts/website.mjs` has a landing page with a section and a counter for each framework and links to each package's npm page, the `vue` language for highlighting, descriptions for three frameworks, and a warning for pages that are not in the site's `sitemap.xml`.
- **Docs are tested.** The React docs test skips samples that import Vue or Angular (and still checks every link and heading anchor on every page). `packages/vue/test/docs.test.ts` puts each Vue sample of the pages and READMEs through the Vite plugin, and `packages/angular/test/docs.test.ts` through the Angular transform, so a rune in a wrong place in the docs fails. They are compiled, not type-checked.
- **Found.** `provideRunes()` was documented but not in the Angular example; it is now in `examples/angular` and the 8 Playwright runs pass with it.
- **Checks that ran.** `npm run build`, `npm run typecheck`, `npm test` at the root (angular 41, core 333, react 1277, transform 6, vue 60); `npm run website` into a copy of the site: 36 files, no broken link; the Playwright tests of `examples/angular`. The generated pages were not opened in a browser.
- **Angular conformance (2026-12-18):** `packages/angular/test/svelte.test.ts` runs the same samples as views (the text of each node and the handlers, read through a `computed`; not mounted components). 32 of 33 passed first time; `$state.snapshot` tracks and two `$state` of one object stay independent in Angular. The one difference: effects in an `$effect.root` run in a microtask, so the first run sees what the constructor set (README).
- **Update (2026-12-18):** `vue-derived-and-effect`, `vue-recipes`, `angular-derived-and-effect` and `angular-recipes` are written; the undo and reaction recipes are run by a test in each package; the docs tests of Vue and Angular now type-check the compiled `.ts` samples of each page together (a README sample with no imports was found; `.vue` files are not checked, that needs `vue-tsc`). The site was generated into a copy (`D:\work\re-runes-trials\site-copy`: 40 files, no broken link); the checkout of the site's repository has uncommitted edits that are not mine, so it was left alone.
- **Website:** generated into the site's repository and pushed (2026-12-18, `b1d028e` there), with the 13 new pages in its `sitemap.xml`.
- **Update 3 (2026-12-18), fixes for the open limits of Vue and Angular:** *Vue:* the request guard (the plugin compiles state with a check in a build for the server, `ssr`; a request renders while `getCurrentInstance()` is set; tested with `renderToString` and with Nuxt 4 `build` and `dev`, where a write from a page is a 500), `$effect.tracking()` (it reads the link that a tracked read leaves on a ref, Vue 3.5). *Angular:* parallel compilation stays on (a `Worker` subclass adds `--require worker-hook.cjs`; Super Productivity dev build 19.7 s, against 27 s before and 21 s without re-runes), the webpack builders are wrapped (`browser`, `webpack-dev-server`, `webpack-karma`; `ng add` maps them; a build, `ng serve` in a browser and a karma run were checked), a lazy route is compiled. **Left, and why:** `$inspect.trace`, `entryState` and the DevTools bridge read core's graph, and Vue's refs and Angular's signals have no hook for them (Vue has `onTrigger`, which a trace could use, not built); no ESLint plugin for either (no rule found to be needed); source maps do not reach TypeScript (the hook returns text, a map cannot travel with it); `vue-tsc` takes `let on = $state(true)` for the constant `true` (it needs a language plugin, not this package); Nx and the Angular language service are untried.
- **Update 4 (2026-12-18), published, and forms:** 0.10.0 of all five packages is on npm (the Publish workflow, trusted publishing; CI on Node 20 was failing on one core test that needs `Set` algebra methods from Node 22, now gated). Install checked from the registry in a throwaway project (React and Vue built with the plugins and run; Angular's builders, schematic and schemas present). Docs for inputs and forms in `docs/forms.md`, `docs/vue-forms.md` and `docs/angular-forms.md`: the React and Vue samples are run by the package suites (`forms.test.tsx`, `forms.test.ts`), the Angular ones in a fresh `ng new` app with `@angular/forms` (not a dependency of this repository, so the suite type-checks them against a stub).
- **Update 5 (2026-12-18), `$inspect.trace` for Vue:** it works as the first statement of an `$effect` or `$effect.pre`: the runtime puts `onTrigger` on the running watcher (`getCurrentWatcher()`, Vue 3.5, development builds) and logs what it heard before each later run; the compiler has a `trace` option in a target. Not in `$derived.by` (a `computed` has no such report here).
- **Update 6 (2026-12-18), `entryState` and Redux DevTools for Vue and Angular:** `entryState` is wrapped like `persisted` (a check with a stand-in for the Navigation API in both packages). `devtools` for Vue is built on a new `connectDevtools(options, { snapshot, watch, apply })` in core, which core's own `devtools` now uses too (its tests are unchanged); it takes an object or an array made by `$state` (a class instance is not shown: its fields are accessors). Angular's `$state` objects are core's proxies, so `@re-runes/angular/devtools` is core's with a message of its own. The real panel is still not tried by hand (as for React). **Left, and why:** Angular has nothing that says what made an effect run, so `$inspect.trace` stays a compile error there; a class instance in DevTools for Vue and Angular (its fields are not in a graph that could be read as a whole); source maps to TypeScript for Angular (the hook returns text); a `vue-tsc` language plugin for the boolean-literal typing; Nx and the Angular language service (untried); no ESLint plugin for either (no rule found to be needed); the Redux DevTools click (by hand).
- **Update 7 (2026-12-18), hydration of a late component in Vue (audit V2):** it was real. A component with an async `setup` under `<Suspense>` hydrates after `mount()` has returned, when the flag was already off, so it read the real value of a `MediaQuery` and Vue warned "Hydration text content mismatch" (the DOM was then corrected). A component now counts as hydrating while it is set up or rendered with an element from the server and not yet mounted (`getCurrentInstance()`), and what it read is read again in a microtask once it has rendered. Tested with a Suspense tree in jsdom, and with a client-only app, which gets the real value at once. Angular (`@defer (hydrate on …)`, 2026-12-18): looked at, and no change is needed. `provideRunes()` ends hydration at `whenStable()`, so a block that hydrates later reads the real value at once. In a development build served by the SSR server, a block with `@if (wide.current)` that was `false` on the server hydrated on a click to the other branch with no NG0500 and the right DOM: Angular rebuilds a branch that differs and does not compare text. A mismatch would take a difference in the structure of one template, which a rune read does not make.
- **Update 8 (2026-12-18), `$state(true)` in a Vue template (trial bug R1):** `vue-tsc` took `let on = $state(false)` for the constant `false` in a template, so `@click="on = true"` was a type error (the fix was `$state<boolean>(false)`). `$state` and `$state.raw` of `@re-runes/vue` now give a `boolean` for a boolean literal (`Widen<T>` in `src/index.ts`); other types are as they were. Tested with the TypeScript API (`test/types.test.ts`) and by `vue-tsc` in `examples/vue`, where `App.vue` now writes `$state(true)`. A union of literals (`let mode: 'a' | 'b' = $state('a')`) is still narrowed, as it is for a plain `let`: documented in `docs/vue-limits.md`. Version 0.11.4.
- **For the user.** Run `npm run website -- D:\work\pavlovt.github.io` and commit and push that repository; its `sitemap.xml` lacks the nine new pages (and `recipes`, which was already missing): the script lists them. Nothing was published or pushed.

## Phase 6 — fixes from the audit (2026-12-13)

[AUDIT.md](notes/AUDIT.md) is a technical audit of `@re-runes/core` and `@re-runes/react`; [AUDIT-PLAN.md](notes/AUDIT-PLAN.md) checks each finding against the code and splits the fixes into milestones, with the detail of each. All are done, one commit or more each, with a patch version per change.

| Milestone | What | Commit | Date |
| --- | --- | --- | --- |
| M27 | Core quick fixes (graph, owner, window, inspect) | 70367f8 | 2026-12-13 |
| M28 | Core server, hydration and built-ins | 08634e7 | 2026-12-13 |
| M29 | React runtime quick fixes | beeaea3 | 2026-12-13 |
| M30 | React concurrency and render lifecycle | 259cbd2, b55a2d5 (a regression: module bodies run outside any render) | 2026-12-13, 12-14 |
| M31 | Handles, `useStandIn`, `tracked` | 48855cd | 2026-12-13 |
| M32 | `proxy.ts` correctness | 8b38d84 | 2026-12-13 |
| M33 | Proxy memory | ee0f487 | 2026-12-13 |
| M34 | Transform correctness | e134b4f | 2026-12-13 |
| M35 | Integrations: bundlers and Next, query and ESLint | bb27bac, 77bf65f | 2026-12-14 |
| M36 | Two copies of core: a development warning when two copies of core or react load | 2696804 | 2026-12-14 |
| M37 | Refactors with no change of behavior: `transform/index.ts` and `proxy.ts` split, DESIGN.md brought up to date | 4a17a3b, 7a66440, 7f0fe7f | 2026-12-14 |

After the milestones: a check of M27–M34 against the audit (7372880), the invariants in DESIGN.md with a hostile matrix test (8ddedd5), and the docs and changesets for the fixes (0ecf8b6). Released as `@re-runes/core` 0.7.9, `@re-runes/react` 0.7.10 and `@re-runes/transform` 0.7.1.

### M38 — `resource`

Server data as state: a fetch that follows state, with a cache, and the answer of the server hydrated without a second request. Criterion 1 of "Before 1.0" below.

**Result (2026-12-18): done; published in 0.12.0 (tag `@re-runes/react@0.12.0`).**

`resource()` in `@re-runes/core`, passed through by React, Vue and Angular, is a plain function, not a rune, that gives back an object. The value its first function returns is the cache key. `keepPrevious` defaults to `false`, so a filter never shows the data of another one. For the server, each instance has its own `load()` and `dehydrate()`, and a `hydrate` option in the browser, so a page rendered on the server carries its data and is not fetched again. There is no mutation helper: a write is a plain async function, followed by `set()` or `invalidate()`. What it leaves to TanStack Query: retries, paging, polling and mutation lifecycles, which work beside it. See docs/resource.md.

### M39 — the short form of resource follows nothing

A fetcher alone, `resource((ctx) => ...)`, used to follow the state it read before its first `await` in core and React, but not after a start that found a fresh answer, and never in Vue and Angular.

**Result (2026-12-19): done.**

Now it follows nothing, in every framework. Core runs the fetcher inside a new read probe (`probe()` in `graph.ts`, an observer that records reads and subscribes to nothing); in development a fetcher that read state logs one warning per resource, naming it and saying to give that state as the source. Vue and Angular wrap the fetcher with their own probe (a stopped effect, a consumer that only records), because core cannot see their state. `getAbortSignal()` in a fetcher alone is now an error: use the `signal` of the context. See AUDIT-2026-12-19.md, R1 and R2.

### M40 — keys, `clear()` and data of a user

The cache key was the source value as JSON, which gave different values one key, and production gave a value with no JSON form a key that every such value shared.

**Result (2026-12-19): done.**

A source value with no JSON form (`BigInt`, `Map`, `Set`, function, symbol) is refused in production as in development. `NaN`, `Infinity` and `undefined` in a source have keys of their own (`{ page: NaN }`, `{ page: null }` and `{ a: undefined }`, `{}` differ). New `clear()` drops every answer and the request that is running, and fetches again at once if something reads the resource; it also works while the last reader is leaving. docs/resource.md has a section on data that belongs to a user (the user's id in the source, `clear()` on sign-out), and the three shop examples do both. See AUDIT-2026-12-19.md, R3, R4 and R6.

### M41 — the rest of the resource API

**Result (2026-12-19): done.**

Five decisions. (1) R10: `Resource<T, Current>` has a second type parameter, and `resource()` with an `initial` that cannot be `undefined` gives `Resource<T, T>`, so `current` is `T` (`NoInfer`, TypeScript 5.4 or later); `Resource<T>` still compiles. (2) R5: a rejection with `undefined` sets `error` to an `Error` that names the resource. (3) R9: `load()` waits for the newest request and gives its outcome. (4) R7: documented, not changed: `current`, `loading` and `error` share one version, so a reader of `current` runs again when only `loading` changes. (5) R8: documented, not changed: `loading` can be `true` with `error` set, and with no reader it is what the first reader will see. Each has a test; R7 and R8 are pinned by tests that pass.

### M42 — Easy for AI to use

Nothing in the project told an AI coding assistant where to start, and the library is newer than any model's training data, so Svelte and framework habits went wrong, some of them with no error.

**Result (2026-12-19): done.**

A "Rules for AI coding assistants" page for each framework (docs/ai-rules.md, docs/vue-ai-rules.md, docs/angular-ai-rules.md): setup, 13 to 15 rules with what happens when each is broken (a compile error, a throw, or nothing), and what differs from Svelte. The pages are tested with the other docs, and each rule was checked against the compiler or the source. All of `docs/` now ships in the React, Vue and Angular packages (`prepack` copies it), so the pages are at `node_modules/@re-runes/<framework>/docs/`. The website script also writes `llms.txt`, `llms-full.txt` and a markdown copy of each page. The runes have JSDoc with an example and a link. Each getting-started page and package README has a block to paste into `AGENTS.md` or `CLAUDE.md`. Not done: forwarding development warnings to the terminal, and a trial with a fresh model on fixed tasks.

## Phase 7 — a GraphQL back end (asked for 2026-12-29)

### M61 — A store on a GraphQL back end, in React (a trial)

Asked for by the owner on 2026-12-29. No page and no example here uses GraphQL: the shop examples talk to a fake REST server in the page. [Hino](https://github.com/pavlovt/hino) has a store of middle size whose data all goes through GraphQL (`integrations/store-api`, with a SvelteKit front end in `integrations/store`). The owner wants that store with re-runes too, in React, Vue and Angular. This trial comes first and decides how. It is M52 of Hino's `PLAN.md`, step 1, and is built here.

**Result (2026-12-29): done, in `examples/store-graphql` (c72676d, d1929da, 2232f2a).** It works on the unchanged `store-api`: 21 browser tests, each on the dev server and on a production build. Reviewed, and what the review found in the example is fixed. Not run in CI, which has no clone of Hino. Server rendering was not tried.

What is built: `examples/store-graphql`, React with Vite, the shop without the admin: the catalogue, the search with its suggestions, a product with its stock as it changes, the cart, the checkout, sign-in and the orders. The back end is `store-api` unchanged, read from a clone of Hino beside this repository, as the owner decided (`HINO_DIR` names another place); it is not published.

How it reaches GraphQL, decided for the trial:

- The client is `createGraphqlClient` of `hinojs/client`, with documents of gql.tada, so the types of every answer come from the schema. No GraphQL client with a cache of its own (urql, Apollo), and no torioki: every operation is a `POST` to one path, which its cache cannot tell apart.
- A query is a `resource`: `resource(() => variables, (variables, { signal }) => gql.send(Document, variables, { signal }))`.
- A mutation is a plain async function. It calls `set()` with its answer where the mutation and the query select the same fields (the store's mutations answer with the whole `Cart`, `Order` or `Product`), and `invalidate()` on the other resources that it made old.
- The subscription `stockChanged` is `gql.listen`, which feeds `set()` of the product's resource.

What it has to answer, each with the code that showed it:

1. Which resources each mutation has to name, and whether that list stays short enough to write by hand. If not: a way to drop several resources by a name, in core.
2. A list by cursor (`products(first, after)`): one key for each page is there; a list that grows as it is scrolled is not.
3. An answer with `data` and `errors` together: `resource` has one `error`.
4. Server rendering: the SvelteKit store makes every call on the server, and this one fetches in the browser. Whether `load()`, `dehydrate()` and `hydrate` carry a page of the store.
5. The lines and the requests, against the SvelteKit store.

*Done when* the example passes the shop part of Hino's browser test (`integrations/e2e/store.spec.ts`) and its own tests here, and the five answers are written under this milestone. Ask the owner before a change of the public API that an answer calls for.

**The five answers.**

1. **What a mutation names** (`src/store/actions.ts`, 12 resources): a cart change 3, placing an order 8, paying or cancelling 5, a review 4, sign-in, sign-up and sign-out 7. Writable by hand only because three helpers group the names (`cartIs`, `productsChanged`, `visitorIs`). It is error-prone: a forgotten name shows old data with no error, and the review found one (the product after a payment) and a late answer written after sign-out. `set()` with a mutation's answer works well when query and mutation share a fragment. A way to drop several resources by a name would replace the helpers.
2. **The cursor list:** one key for each page works; Back and "First page" make no request. With `keepPrevious` nothing says whose data `current` is, so the answer is tagged by hand. A list that grows was not tried; the answers of other keys are private, so kept pages cannot be joined.
3. **`data` and `errors` together:** the home page asks with `partial: true`, so the errors are part of `current`; `error` is left for a failed request. Drawback: a partial answer replaces a complete older one and counts as fresh for the whole `staleTime`.
4. **Server rendering (read, not tried):** the shop is made at module level and its router reads `window`, so it needs `createContextStore`, the URL passed in and a client for each request. `load()`, `dehydrate()` and `hydrate` work on one resource each, so a page of several needs a map by name passed through every class. `load()` never rejects, so a 404 or a redirect is read from `error` and `current`.
5. **Lines and requests** (measured before the review's fixes): 2481 lines in 32 files against 2364 in 61 for the SvelteKit store, without admin, styles, schema, generated files and tests. One flow from home to sign-out: 21 requests against 18.

### M62 — What the trial found

What M61 finds in re-runes is fixed here, each as a step of its own with a test; what it finds in Hino goes to Hino's plan. Then a page of the docs, "GraphQL", from the example. Only after this do the stores in Vue and Angular follow (Hino's M52, step 3), in this repository or in Hino's `integrations/`, as the owner decides then.

**Result (2026-12-29): done, released as 0.15.0.** Findings 1, 2 and 6 were fixed first (ad07a1f, 65ec38b, bdbebec, f1190b2, 5652aff, 1077429). Then the owner accepted the proposals: `update()` (A), `set(value, { for })` (B), `resourceGroup()` (D), `searchParam` hearing `pushState` (part of E) and `invalidate()` sending in a microtask (F), in 3d8e47b and 14ecd7e; the example uses them (6626924), and the "GraphQL" page is `docs/graphql.md` (b00f1d8). G, which was advised to be left, is fixed because the owner asked for it (e619a20). C stays documented only, as the owner decided. Sharing, debounce and a router are not built. Each step was reviewed. The size budgets went up: core 30,000 to 31,500 B, react 48,000 to 49,500, angular 8,000 to 8,300.

What is left: an effect that uses an instance through a `$derived` runs on each change of it; a plain `#x = resource()` never starts and only warns; `clear()` still sends the request for a page that is left after the next microtask; a draft derived directly from a resource's `current` is reset by a refetch, because `current`, `loading` and `error` share one version (splitting it changes documented behaviour: the owner decides); `searchParam` was tried only with a stand-in for the Navigation API.

What M61 found, checked by the review against `packages/core`:

| # | Found | Workaround in the example |
| --- | --- | --- |
| 1 | An effect that uses a class instance read in render runs again on every change of it, with no warning (a subscription reopened without end) | read `shop.search` inside the effect |
| 2 | A resource in a `#private` field behind a getter never starts for a component; `loading` stays true. `docs/resource.md` reads as if it starts | a public field |
| 3 | Reading a class starts every resource in its public rune fields (documented), so `/cart` also fetched the checkout and the account | resources without a source as fields of the root |
| 4 | `set()` drops a running refetch and marks the old data as fresh | wait for `loading` |
| 5 | `set()` after an `await` writes under the source of that moment (a shirt's data shown for a lamp) | check the id first |
| 6 | `clear()` just after leaving a page sends a request that is then aborted | `flushSync` |
| 7 | Smaller: two resources with one query share nothing; no debounce; no router, and `searchParam` does not hear `pushState` | written in the example |
| 8 | `set()` of a part of an answer (the live stock) restamps the whole answer as fresh, so an old price can be shown (point 4 again) | none |

### M63 — What an audit of three stores asked for

Hino's stores in React, Vue and Angular (M52 there) were built with 0.15.0 and audited on 2026-12-29 (`AUDIT-APPS.md` in that repository). Five of its suggestions are for re-runes. The decisions are in `DESIGN.md`, "Decisions from M63".

**Result (2026-12-29): built, reviewed twice, and released as 0.16.0.**

1. `begin()` of a resource and of a group: a write whose late answer is refused.
2. `resourceGroup(name, { clearOnRestore, tabs })`: cleared when the page comes from the back/forward cache, and in the other tabs. Tried in Chrome with two tabs and a restored page.
3. `resource(…, { when })`: asks only while a condition holds.
4. `@re-runes/core/runes`: one rune file for the three frameworks. The examples for Vite, Next.js, Vue and Angular passed their browser tests with their rune files changed to it; the examples themselves keep the names of their packages.
5. Making and first reading deep state costs about 40 % less than it did. It is still 2.5 to 4 times Vue's, for the reasons in `DESIGN.md`.

Left out: a write of a group that knows by itself which resources a mutation changed; hearing a sign-in that no `clear()` announces, which still needs the user in the answer; an ESLint plugin for Vue and Angular. Not tried: a rune file in a pnpm workspace with Angular or Next.js, where the framework packages must be listed in the shared package. Tried by hand: a component of an app over a store that was compiled against another installed instance of `@re-runes/react`, with one core. It renders, follows and refuses writes on a server as with one instance, in development and in production. In development it can warn falsely that a component "does not follow that state", when the component also calls a hook of the other instance: each instance keeps its own list of what a render follows (`session` in `packages/react/src/react/runes.ts`), and core has one read hook. Keeping that list in core would end it.

Known and left: `ReactiveMap`, `ReactiveSet`, `ReactiveDate` and `ReactiveURLSearchParams` stay in every bundle that uses anything of `/reactivity`, since they have a member named by the symbol `COPY`, which any object can be asked for, and static blocks. It was so in 0.15.0. The size budget of core went from 31,500 to 36,000 B; about 2,500 B of that are the stand-ins of `@re-runes/core/runes` and the part of the Vite plugin that replaces them, which no app loads.

## Phase 8 — a resource bound to an HTTP client (asked for 2026-12-29)

### M64 — `resource` without a fetcher, on `fetch`, torioki or another client

Asked for by the owner on 2026-12-29, who also writes [torioki](https://github.com/pavlovt/torioki) and wants the two to fit closely. Today a rune file with torioki names the client in every call (`query(api, () => …)`), and a `resource` whose fetcher is torioki does not hear a write: `docs/resource.md` tells the reader to call `refetch()`. The owner also asked that the same way in serves other HTTP clients, `fetch` at least. **Not built: this is the plan.** The part of torioki is in its `PLAN.md`, "Bound to a client, for re-runes", steps 41 to 44.

What a store looks like then. The client is named once, and the source gives the call:

```ts
// api.ts, with fetch
import { bindResource, fetchClient } from '@re-runes/react/reactivity';
export const resource = bindResource(fetchClient({ baseURL: '/api' }));

// api.ts, with torioki: the same resource, and torioki's query, action and stream without the `api` argument
import { bind } from 'torioki/re-runes/react';
export const { resource, query, action, stream } = bind(api);

// api.ts, with any other client, here ky
export const resource = bindResource({ send: (call: Call, { signal }) => ky(call.url, { ...call, signal }).json() });

// todos.rune.ts is the same with each of them
export const todos = resource<Todo[]>(() => ({ url: '/todos', query: { done: filter.done } }), { initial: [] });
```

It is split in three parts, so that core names no client:

1. **`follow`, an option of `resource`.** A function that runs while something reads the resource, and gets a way to say that its answers are old. It starts where `#listen()` starts the listeners of `refetchOnFocus`, and ends with them. It is how a resource hears a client's cache, a WebSocket or a `BroadcastChannel`.
2. **`bindResource(client)`.** It gives a `resource` whose source gives the call and that has no fetcher. A client is an object with `send(call, { signal })`, which gives the parsed answer, and optionally `follow`. What it returns is a `Resource` as ever: `when`, `begin()`, `for`, `resourceGroup`, `load()` and `dehydrate()` work, because nothing of them changes.
3. **`fetchClient(options)`.** The client for plain `fetch`: a base URL, headers, a query as an object, JSON in and out, and an error with the status for an answer that is not ok. It has no `follow`: `fetch` keeps nothing, so nothing gets old behind the resource.

torioki is then one client of that contract, in its own repository, and `fetch` is another. axios, ky, ofetch and Hino's typed client need the three lines above and no package.

Settled with the owner (2026-12-29):

- `resource` stays what it is, with its own cache by source value. It is not rebuilt on torioki's cache: the two give `set()`, `invalidate()` and `staleTime` different meanings, and core imports no client.
- torioki's `query`, `action` and `stream` stay, bound by the same `bind(api)`. `query` has what a bound resource has not: `stale`, `storedAt`, `change()` with rollback, `select` and `refetchInterval`.
- The glue for torioki lives in torioki, as it does now.
- The names are `follow`, `bindResource` and `fetchClient`.
- `fetchClient` has no writes. It has no `post`, `put`, `patch` or `delete` that tell the resources of the same client that a path is old: that is the cache of torioki, built a second time. A write is a plain function, and `resourceGroup` with `invalidate()` says what it made old.
- torioki raises its peer range to 0.17.0 of these packages when its `bind(api)` gives a `resource` (its step 42).

Open, and decided in step 1:

- **The name of the type of a client.**
- **What `follow` is given.** A function that marks all kept answers old is the least. A client that drops by tag also has to know the call that is shown now.
- **`follow` and `when`.** While `when` gives `false` no request is made, but `invalidate()` still acts on what is kept. Whether `follow` runs then.
- **The key.** A source value must be plain JSON. A call with a `URL`, a `Headers` object or a body that is a `FormData` is not. Either the client says how a call is keyed, or it is a limit of the docs.
- **The type of the answer.** Named (`resource<Todo[]>`), or read from a call that carries it, as torioki reads `'~data'` of a typed call of Hino.
- **On a server.** `follow` never runs there, as no listener of a resource does. `fetchClient` has to take a `fetch` and headers for each request, or a page of one visitor is fetched with the cookie of none.

Models and effort are as section 7 of [AUDIT-PLAN-2026-12-19-0.13.0.md](notes/AUDIT-PLAN-2026-12-19-0.13.0.md) says: high for `resource.ts`, medium for tests, docs and types, low for an edit given word for word. The design is Fable's, as that of the frozen API is: these names are frozen by 1.0 in two libraries. The session that starts the agents writes the briefs and runs the checks; Opus, medium, is enough for it. Each step that changes behaviour starts with a test that fails.

| step | what | files | work | plan / review |
| :-- | :-- | :-- | :-- | :-- |
| 1 the design | Every point under "Open" above, with the reason. A sketch of each type, compiled. What `bind(api)` of torioki needs from the contract, read against `src/reactive.ts` there, so that step 42 of its plan needs no change here | `DESIGN.md`, "Decisions from M64" | Fable, high | The owner reads it before step 2 |
| 2 `follow` | It starts with the first reader and ends a microtask after the last, as the request does, so `StrictMode` and one component replacing another make one subscription. It never runs on a server. A throw in it does not stop the resource. `clear()` does not end it | `packages/core/src/resource.ts`; tests in core, and in React (with and without React Compiler, in `StrictMode`), Vue (made in a component, and at module level) and Angular | Sonnet, high | Review: Opus, medium |
| 3 `bindResource` | The contract of a client and the bound `resource`, exported by the `reactivity` entry of the three packages, with a stand-in in `@re-runes/core/runes/reactivity`. Type tests: the named type, the carried type, `initial`, `for` | a new file in `packages/core/src`, `reactivity.ts`, `runes-reactivity.ts`, the three `reactivity` entries | Sonnet, medium | Read in step 6 |
| 4 `fetchClient` | As step 1 decides. Tests against a fake `fetch`: the base URL, a query, a body, an answer that is not ok, an abort, an answer that is not JSON. A test that an app which does not import it does not carry it. The size budgets are raised on purpose, by what was measured | a new file in `packages/core/src`, `packages/react/test/side-effects.test.ts`, `scripts/size.mjs` | Sonnet, medium | Read in step 6 |
| 5 the docs | "With an HTTP client" in `docs/resource.md`, with `fetch`, torioki, and one sample each for axios, ky and Hino's client. "When `resource` is not enough" no longer says that a write is not heard. `docs/api.md`, `docs/reactivity.md`, `docs/frameworks.md` (the shared rune file), the three limits pages and the three pages of rules for assistants. A changeset, minor | `docs/`, `.changeset/` | Sonnet, medium | none |
| 6 the review | An independent read of steps 2 to 4 against the invariants of `DESIGN.md` that apply: concurrent React, the server, hydration, cleanup, memory, two copies of the package. What to look for: a listener that stays after the last reader, a `follow` that runs twice for one resource, a request of one visitor made with another's headers, a call that cannot be keyed and fails late | none | none | Opus, high. A list of real problems, or none. Sonnet, high, fixes each with a test that fails first. A problem of design goes back to Fable |
| 7 the release | 0.17.0 (M63 went out alone, as 0.16.0). `RELEASING.md` as it is, then the website. Ask the owner first: the Publish workflow is theirs to start | `CHANGELOG`s, the versions | Sonnet, low | none |

**Order, over both repositories.** Step 41 of torioki (`bind` for `query`, `action` and `stream`) needs nothing from here and can be built first. Then steps 1 to 7 here. Then steps 42 to 44 of torioki, which need 0.17.0. Step 5 here names `bind(api)` of torioki, so its torioki sample is checked when step 42 is done.

*Done when* a store with `fetchClient` and one with torioki's `bind(api)` pass the same tests in React, Vue and Angular, a write through torioki is shown by a bound resource with no `refetch()`, and criterion 1 of "Before 1.0" holds again: this milestone designs new public API of `resource`, so that criterion is open until it is shipped or dropped.

**Result (2026-12-29): steps 1 to 6 are built, and the version is 0.17.0.** Every step was done in one session by Fable, at the owner's word, in place of the models named in the table. `follow`, `bindResource(client)`, `fetchClient(options)` and `HttpError` are in all three `reactivity` entries and in `@re-runes/core/runes/reactivity`; the decisions are in `DESIGN.md`, "Decisions from M64". The review (step 6) found two things, each fixed with a test that failed first: a component that read a bound resource made in a plain file never updated, with no error, so the scan of imports now takes a file that binds a resource for shared state; and `resource<string>(…)` named the call and not the answer wherever a call can be a string. The budget of core went from 36,000 to 37,500 B for the two new exports; an app that uses neither carries neither.

Left out: one import name for torioki that every plugin reads as its own entry (`torioki/re-runes`), as `@re-runes/core/runes` is read. A shared rune file would need it, since `bind` is imported from the entry of one framework. It is proposed and not asked for. Also left out: a client that is registered once for the whole app, so that no `api.ts` exports `resource` (a module-level singleton, with the two-copies problem, and one client for each app), and a `$query` rune (the runes are Svelte's names).

## Phase 9 — what the audit of 0.17.1 asked for (2026-12-30)

The audit is [notes/AUDIT-2026-12-30.md](notes/AUDIT-2026-12-30.md), and the plan with the steps of each milestone is [notes/AUDIT-PLAN-2026-12-30.md](notes/AUDIT-PLAN-2026-12-30.md). **Result (2026-12-30): all six milestones are built, in one session by Fable, and the versions are 0.17.2 (M65 and M66) and 0.18.0 (M67 to M70).** Each fix has a test that failed first. The decisions are in `DESIGN.md`, "Decisions from M65" to "M70", and the result of each item is in section 6 of the plan. One item was closed as declined, at the owner's word: `$inspect.trace` stays a compile error in Angular.

- **M65** — a type check of compiled output for Angular, and `typeof` of a rune variable in every type position.
- **M66** — `$inspect` at module level in Angular, the `splice` of the devtools, the four Lows of `stop()` in Vue and Angular. Then 0.17.2.
- **M67** — a failed `load()` that the server can see.
- **M68** — `ng add` adds `provideRunesServer()`, and a warning when a server renders with no request guard.
- **M69** — left open before 1.0: `$inspect.trace` in Angular, `ReactiveMap.getOrInsert` in the types, `ReactiveValue` exported, frozen compiled output.
- **M70** — the size budgets. Then 0.18.0.

## Phase 10 — what the ports of real apps asked for (2026-12-31)

- **M71** — `pages` and `bindPages`, a list that grows page by page, and `keyed`, a resource for each key. Asked for by the ports of Docmost, Chartbrew and Umami. The design, with the tests, is [notes/DESIGN-pages.md](notes/DESIGN-pages.md), and what was decided is in `DESIGN.md`, "Decisions from M71". In all three frameworks, and torioki has `bind(api).pages`. **Result (2026-12-31): built, not released.** Left out: a window of pages, counting the readers of a member in Vue and Angular, and a warning for `useFactory` whose factory reads a prop.

## Phase 11 — small gaps beside TanStack Query (asked for 2026-12-31)

The owner asked what `resource` lacks beside TanStack Query. The large items are in `docs/resource.md`, "When `resource` is not enough", and stay as they are: torioki or TanStack Query has them. Five smaller ones were not written anywhere. Two are planned, three are left out with a reason. Neither milestone is started.

- **M72 — `previous`: whose data is shown.** With `keepPrevious`, `current` is the data of the previous source value while the new one loads, and nothing says so: `loading` is also `true` for a refetch of the same value. A read-only member `previous` is `true` only while `current` is the data of another source value than the present one (TanStack Query's `isPlaceholderData`), so a list can be dimmed while another filter loads. The resource already knows it (`#from` beside `#key`).
  - *Steps.* (1) The name and what it is in each state, as a table in `DESIGN.md`: no `keepPrevious`, an idle source, `pages` while a new source value loads, a member of `keyed`, the server and hydration (always `false` there, so the HTML matches). (2) Core, with a test that fails first for each row of the table. (3) The wrappers of Vue and Angular, and the type of a bound resource. (4) The kind in the hostile matrix: a component that reads only `previous` updates when it changes, with and without React Compiler. (5) `docs/resource.md` ("Reading the result", "Lists, search and pagination", the compared table), `docs/api.md`, the pages of rules for assistants, a changeset, minor.
  - *Not in it:* an `isStale` member (`loading` already says that a request will start) and a member for the first load (`loading && !current` is in the docs).
  - *Done when* the shop example dims its list with `previous` in React, Vue and Angular, and the same browser test passes in the three.

- **M73 — one place that hears a failed request.** An app shows a message, writes a log or signs the user out on a 401 in one place (TanStack Query's `QueryCache({ onError })`). Today each resource is watched by an `$effect` of its own. Proposed: an `onError` option of `resourceGroup(name, options)`, called with the error and the resource's name for each failed request of a resource in the group. A group is something an app already makes and each resource names, so there is no new singleton.
  - *Steps.* (1) The design, in `DESIGN.md`: the option of a group, or an `onError` of `bindResource(client, …)`, or both; what is not reported (an abort that the resource caused, a request that was replaced, a failed `load()` on the server, which the loader sees with `{ throw: true }`); whether a request that fails again reports again; what happens when the handler throws; two copies of the package. (2) Core, each rule with a test that fails first, and a test that the handler is not held after the group is dropped. (3) Vue and Angular: nothing if the group is core's own, checked by a test in each. (4) `docs/resource.md` ("Errors and retries", "Several resources at once"), `docs/api.md`, a changeset, minor.
  - *Done when* the shop example shows the error of any of its resources in one banner, with no `$effect` for each.

**Left out, with the reason.**

- **The error of the server carried to the browser.** Decided in M67 (`DESIGN.md`): an error is not plain data, and a browser that asks again is the better default.
- **Dropping an answer by its age** (`gcTime`). `max` limits what is kept, and `clear()` drops the data of a user. A timer for answers that nobody reads is a new way to leak, for no case that a port has shown.
- **Options for every resource of the app** (`defaultOptions`). A module-level singleton, with the two-copies problem, as the registered client that M64 left out. An app writes its own `resource` function that adds its options.
- **A version for each of `current`, `loading` and `error`.** A component that shows a resource reads `loading` too, so it gains little, and a `$derived` of `current` already gives it to code that needs it. It would change how the three frameworks follow a resource, which is where the hostile matrix has found the most bugs. To be looked at again if a port measures the cost.

Both milestones add public API of `resource`, so criterion 1 of "Before 1.0" is open until they are shipped or dropped.

## Phase 12 — open bugs after the ports (2027-01-01, not started)

To be fixed later, at the owner's word. Found by the ports of Umami (`U-n`), Chartbrew (`C-n`) and Docmost (`D-n`), which [notes/MIGRATION-REPORT.md](notes/MIGRATION-REPORT.md) sums up, and by the work after it (`R-n`, named here). Each was checked against the code of a22ffd2; what is fixed since the report is left out (D-36, D-46). The bugs of getby, the new name of torioki, are in its own `PLAN.md`.

**How to work on them.** In this order. Each fix starts with a test that fails for the reason given, with and without React Compiler where a component is involved, and a new situation goes into the hostile matrix. High is a wrong or missing result with no error; medium is wrong for a moment, a wasted request or a large cost in time; low is a message or a rare case. "Review" is an independent read by the model named, against the invariants of `DESIGN.md`.

| # | id | severity | what | owner first | work | review |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| 1 | R-1 | **high** | A hook that throws a promise it keeps per client never leaves the Suspense fallback | no; the design is written down first | Fable, xhigh | Opus, high |
| 2 | C-15 (rest) | medium | An object that a function gives to a render is walked on each render | no | Opus, high | Fable, medium |
| 3 | U-5 | medium | A computed key and `ReactiveMap.get` follow the whole object | no | Opus, xhigh | Fable, high |
| 4 | C-22 | medium | An edit of a rune file in Vite empties its state and the page stays | yes: reload or keep | Opus, medium | none |
| 5 | D-20 (rest) | medium | No file or folder can be left out of the compiler | yes: the option's name | Sonnet, medium | Opus, medium |
| 6 | D-21 | medium | The scan of imports makes tests that load an app slow | no | Opus, high | Opus, medium |
| 7 | D-38 | medium | Two `load()` at once are two requests | yes: see `ensure()` in Phase 13 | Sonnet, high | Opus, medium |
| 8 | D-19 (rest) | low | An imported constant with a method is a copy in a component | no | Opus, high | Fable, medium |
| 9 | D-31 | low | A failed `more()` and a failed refetch look the same | yes: a new member | Sonnet, medium | Opus, low |
| 10 | B5-F1 | low | Turbopack with React Compiler: a production stack points at wrong lines | no | Sonnet, medium | none |
| 11 | C-2 | low | A Node test cannot say that it is a browser | yes: with getby's C-6 | Sonnet, medium | Opus, medium |
| 12 | U-8 (part) | low | `persisted` writes after the turn, and not an equal value | yes | Sonnet, low | none |
| 13 | R-2 | low, documented | One key of `keyed` can be two resources | no | Opus, high | Fable, medium |
| 14 | R-3 | low, documented | Vue: a component shipped compiled is not guarded in a `v-for` | no | Opus, medium | Opus, medium |
| 15 | R-4 | medium, breaks type checks on upgrade; do it early | A `Resource<User>` does not fit a `Resource<unknown>` | no | Sonnet, high | Opus, medium |

### The bugs

- **R-1 — a hook that throws a promise it keeps per client stays on the fallback.** A library hook does `kept.get(client)`, with a `Map` or `WeakMap` from the client to its promise, and throws the promise until it is done. The client is an imported object or function with methods, so a compiled component gets a stand-in for it. Each retry after the promise gets *another* stand-in, so the hook finds nothing, makes a new promise and throws again, without end. Two ways in: the component suspends on its first mount, or it is mounted and state that the client reads changes, such as a token.
  - *Reproduce.* In `packages/react/test/react/runes/ports.test.tsx`, beside "D-63: another address for a client", with the fixture `Throws` and its `tokens`: (1) render it in `<Suspense>` with the url `b` at once, not `a` first; (2) render `a`, go over to `b`, wait for the answer, then `tokens.b = 'new'`. Expected: the text, with one more promise at most for each step. Today `made` grows until the test times out, so let `push` throw after 12. Both ways fail for both kinds (`callable`, `plain`), with and without React Compiler. The fixture knows of it: `useThrown` in `sources/ports-client.ts` returns early for `a`, with a comment that says why.
  - *Where.* `packages/react/src/react/runes.ts`. `useRuneScope` keeps the `ScopeStore` in a `useState` (line 418), which React throws away with a mount that suspended, so `tracked` (998) and `shownFor` (1213) begin anew. After a change of state the store is kept and `store.wrappers` gives the same wrapped methods again, but `shownFor` looks only in the running render and in what was committed, so it makes a new `Handle` and stand-in on each retry. `useStandIn` (1297) and `useFunctionHolder` (1329) both go through it.
  - *Direction.* The change of state is the smaller half: keep what `shownFor` made for an uncommitted render, as `wrappers` does, and drop it at the commit. The first mount needs an identity that lives outside the component: a stand-in by client and by the versions it was made from, shared by stores that have not committed, whose methods record into the render that calls them. Another way is a documented export that gives the object behind a stand-in, for libraries to use as the key; then each library has to know it.
  - *Risks.* Two components that mount together must not record into each other; a render that is thrown away must leave nothing followed (invariant 2); React Compiler and `memo` still have to see a new identity after a change; nothing may hold a client or a component for good; U-35 and D-63 must stay fixed (their tests are in the same file).

- **C-15 (rest) — an object that a function gives to a render is walked on each render.** A list without state is remembered as looked through, an object is not, because `config.user = user` can put state into it with nothing to see it by. An app whose selectors give objects with large data inside had to freeze the data.
  - *Reproduce.* A rune file with `let data = $state.raw({ rows: [] })` and `export const select = () => data`, 10,000 rows that count how often they are looked into (as the test of C-15 in `ports.test.tsx` does for a list), and a component that reads `select().rows.length`. Render it twice with nothing changed: the second render counts every row again.
  - *Where.* `Recorder.view` in `packages/react/src/react/runes.ts:852` returns `frozenView(value)` at once for what is no plain array; `frozenView` is in core.
  - *Direction.* Remember a walk of an object by its identity where it came straight from a `$state.raw` variable, or for its lists inside alone, by their length, as for a list today. *Risks:* state put into a plain object later is then missed in silence (the test `ConfigUser` in `ports.test.tsx` must stay green), and `docs/limits.md` has to say what is missed.

- **U-5 — a read by a computed key, and `ReactiveMap.get`, follow the whole object.** Every reader of `record[key]` renders for a change of any key, and every reader of `map.get('a')` for `map.set('b', 2)`. The values are right.
  - *Reproduce.* `export const record = $state<Record<string, number>>({ a: 1, b: 1 })`, a hook `useKey(key: string)` that returns `record[key]`, and a component that counts its renders with `useKey('a')`. `record.b = 2` renders it once more; with `record.a` written out it does not. The same with `new ReactiveMap([['a', 1]])` and `get('a')`.
  - *Where.* The transform gives `useModuleRune` a list of keys only for names that are written out (`packages/react/src/transform/index.ts:806`); without one `useModuleValue` registers the whole version (`runes.ts:781` to 792). `ReactiveMap` has one version for all its keys (`packages/core/src/reactivity.ts:68`).
  - *Direction.* Pass the value of a key that is a plain variable of the render beside the names (`useModuleRune(scope, record, [key])`), and refuse it for a key that is computed after an early return or in a loop. For the `Map`, a signal for each key that was asked for. *Risks:* "Decisions from M12" says why reads are not tracked at run time: React Compiler skips them. A key that changes between renders, one that is not there yet, and memory for each key of a large `Map`. `docs/limits.md` does not name this; a line there is the least to do.

- **C-22 — an edit of a rune file in the Vite dev server empties its state, and the page stays.** The module runs again with its initial values. Data that the app loads once is gone until the page is reloaded, with no message. Production is not concerned.
  - *Reproduce.* A Vite dev server with the plugin, a rune file with `export const ui = $state({ rows: [] })` that an app fills once in an effect, and a component that shows the rows. Change any line of the rune file: no rows and no reload. Without a browser: the plugin's output for a rune file has no `import.meta.hot`.
  - *Where.* `packages/react/src/unplugin.ts:70` to 84: `hotUpdate` and `handleHotUpdate` only invalidate importers.
  - *Direction.* A full reload for a rune file that holds state is the simple one. To keep the state over the update is nicer, and has to match variables whose shape the edit has just changed. *Risks:* a reload loses the state of every component; a rune file that only exports functions should not cause one. Look at the Vue plugin for the same. Say in `docs/faq.md` what happens.

- **D-20 (rest) — no file or folder can be left out of the compiler.** The plugin takes no options. A folder with no runes of its own is compiled as soon as one import of it leads to a rune file, and a compiled component reads each imported name while it renders, also one that only a handler uses. That throws for a module which a test mocks in part. One app wrapped the plugin to skip a folder.
  - *Reproduce.* `reRunes({ exclude: /legacy/ })` is a type error and is ignored: a file under `legacy/` that imports a rune file is rewritten. For the read: `vi.mock('./actions', () => ({ a() {} }))`, a component with runes that uses `b` of it in an `onClick` alone. It throws in the render.
  - *Where.* `createUnplugin(() => …)` and the `exclude` that is written in, `packages/react/src/unplugin.ts:13` and 50; the webpack and Turbopack rule in `next.ts:79`.
  - *Direction.* `include` and `exclude`, as other plugins have them, in all entries. Then read an import where it is used, if it is used in handlers alone. *Risks:* an excluded component that reads state does not update, in silence, so development should still warn. Turbopack's rules take globs and no functions.

- **D-21 — the scan of imports makes loading an app slow in tests.** In one port a test went from 3.0 to 10.9 s, and the suite from about 110 to about 300 s. Nearly all files were looked at, and few were changed.
  - *Reproduce.* Generate 600 `.ts` files that import each other through barrels, one of them a rune file. Count the calls of `resolve` and `read` while each file goes through `scanImports` once: many for each file, not about one. Assert on the counts, not on time.
  - *Where.* `packages/react/src/follow.ts:127` to 150. `scanned` and `parsed` are kept by content, but `resolved` and `contents` are made anew for each file that is transformed.
  - *Direction.* Share what was resolved and read between the calls of one build, and drop a file's entry in `watchChange` and `hotUpdate`. *Risks:* a stale entry leaves a component that no longer follows its state (see the comment at `follow.ts:249`); Vitest's workers each have their own memory, so measure first how much is repeated inside one.

- **D-38 — `load()` aborts the request that runs, and asks again.**
  - *Reproduce.* In core: `await Promise.all([thing.load(), thing.load()])` with a fetcher that counts: 2, and the first signal is aborted.
  - *Where.* `#move` in `packages/core/src/resource.ts:1000`: for `load`, `need` is always true. It is as written in the JSDoc of `load` ("Fetches for the source as it is now"), so a changed default breaks who uses it to ask anew.
  - *Direction.* Leave `load()` and add `ensure()` (Phase 13). *Risks:* a request that `invalidate()` marked as old must not be joined.

- **D-19 (rest) — an imported constant with a method is a copy with bound methods.** `===` with the constant is false in a compiled component, and a test that compares an argument fails.
  - *Reproduce.* `export const NODES = { a: 'x', make() { return 1; } }` in a plain file, and a component with runes that gives `NODES` to a spy: the spy did not get `NODES` itself.
  - *Where.* `hasMethods(value)` in `useModuleValue`, `packages/react/src/react/runes.ts:775`, and `useStandIn` (1297).
  - *Direction.* Begin with the object itself, and change to a stand-in once a method has read state. *Risks:* a method that reads state for the first time in a later render, which React Compiler may have cached by then: that is a component that no longer updates, far worse than this bug. Drop it if no safe rule is found. Do it after R-1, which changes the same code.

- **D-31 — a failed `more()` and a failed refetch look the same.** After both, `error` is set, the pages stay and `loadingMore` is `false`, so a list cannot put "try again" under its last row only for the first.
  - *Reproduce.* `pages` with two pages. Let the third request fail after `more()`, and in another run let a `refetch()` fail: nothing that can be read differs.
  - *Where.* `more()` in `packages/core/src/resource-pages.ts:87`; the failure is stored by `#fetch` in `resource.ts:1055`, which knows `more`.
  - *Direction.* A read-only `moreError`, or a flag. *Risks:* a new public member (criterion 1 of "Before 1.0"), and it has to be compared in `#write` or a component misses the change.

- **B5-F1 — with React Compiler on Turbopack a production stack points at wrong lines.** `docs/limits.md` says that the lines are right. That holds for our output, which keeps them (`packages/react/src/next-loader.ts:48`), but React Compiler runs after it and does not keep them, and Turbopack drops the maps of loaders.
  - *Reproduce.* A Next.js app with `withReRunes`, `reactCompiler: true` and `productionBrowserSourceMaps: true`, and a `throw` on line 10 of a component with runes. The stack names another line.
  - *Direction.* Correct the sentence in `docs/limits.md`, "Build tools", and check whether the current Next.js still drops the maps. Nothing else here can be fixed in this repository.

- **C-2 — a Node test cannot say that it is a browser.** Without `document` a `resource` takes the code for a server's, and `load()` leaves `current` at `initial`. `docs/limits.md`, "Server", documents it and says to define `document` first. getby looks for `window` too (C-6 in its plan).
  - *Reproduce.* In a Node environment: `await todos.load(); todos.current` gives `initial`.
  - *Where.* `SERVER` in `packages/core/src/guard.ts:7`, read once, and `onServer` in `resource.ts:110`, `persisted.ts:28`, `subscriber.ts:21` and `hydration.ts:6`, read each time.
  - *Direction.* One documented switch that both libraries read, in an entry for tests. *Risks:* turned on by mistake on a server, one visitor's state is shown to the next. So it must refuse to work in production.

- **U-8 (part) — `persisted` writes after the turn, and not at all for an equal value.** The first is documented (`docs/reactivity.md`, "Each change is written once, after the code that made it has finished"); the second is not.
  - *Reproduce.* `const p = persisted('k', 'a'); p.current = 'b'; localStorage.getItem('k')` is `null` until a microtask later. `p.current = 'a'` on a fresh key stores nothing.
  - *Where.* `#schedule`, `#replace` and `#write` in `packages/core/src/persisted.ts:222`, 148 and 233.
  - *Direction.* Document the equal value, and add a way to write now (Phase 13). *Risks:* writing `initial` would pin a default that the app may change later, which `#unread` avoids on purpose.

- **R-2 — one key of `keyed` can be two resources, so two requests. Known and documented** (`DESIGN.md`, "`max` counts only what nobody uses" and "`max: 0` of `keyed`"; `docs/limits.md`). The data is right.
  - *Reproduce.* In core's `keyed.test.ts`, with fake timers and `max: 0`: `const a = family.of('a')`, more than a second later `family.of('b')`, which drops `a`, then `const other = family.of('a')`. Read both: two requests for `a`.
  - *Where.* `drop` and `_taken` in `packages/core/src/keyed.ts`: a dropped member comes back at its first reader unless another was made for the key.
  - *Direction.* Hold dropped members weakly by key, so that `of` gives the same one while somebody has it. *Risks:* `max: 0` promises a list that starts anew, so one whose last reader has left must not come back this way.

- **R-3 — Vue: a component that a package ships compiled is not guarded in a `v-for`, with Vue 3.5.49 and later. Known and documented** (`docs/vue-server-rendering.md`). On a server, a child that gets an item of module state as a prop and writes it is not refused.
  - *Reproduce.* As "a list in a template" in `ssr-guarded.test.ts`, but with the parent compiled beforehand and under `node_modules`.
  - *Where.* `packages/vue/src/vite.ts:83` skips `node_modules`; `guarded.ts` is what the others go through.
  - *Direction.* Handle files of `node_modules` that import `ssrRenderList` too, or alias `vue/server-renderer`. *Risks:* a package that is external on the server never reaches the plugin, and Vue's `isReactive` must not be answered differently (`DESIGN.md`).

- **R-4: since 0.20 a `Resource<User>` is not assignable to `Resource<unknown>`.** A component or a function with a prop that takes any resource no longer type checks after the upgrade. Found by Hino's store examples, which now name only the members they read.
  - *Reproduce.* `declare const a: Resource<{ name: string }>; const b: Resource<unknown> = a;` with `tsc --strict`: "Types of property '#follow' are incompatible".
  - *Where.* `packages/core/src/resource.ts`: the private field `#follow` is a function that takes the resource, which makes the class invariant in `T`. The Vue and Angular classes extend it.
  - *Direction.* Type the stored callback without the `T` of the class, and cast where it is called. Check the other private members with a parameter of `T` the same way. The test is a type test in each package that fails today. *Risks:* none at run time; `set` and `update` are methods, which TypeScript compares loosely, so they do not stand in the way.

### Intended, or a limit: nothing to fix

- **D-44 (rest).** A write that the render of content causes, where that content suspended outside a transition, makes React render it again and again. Nothing in React ends that loop (`DESIGN.md`, "the priority of an update"), and `docs/limits.md`, "Rendering", says to write in an `$effect`. To be looked at again if React changes it. `runes/transition-writes.test.tsx` has the cases.
- **C-3.** `loading` is `true` after `load()` of a resource that nothing reads, with `staleTime: 0`: it says what the first reader's start will do (the JSDoc of `loading`, `resource.ts:409`). A line in `docs/resource.md` would help; Sonnet, low.
- **C-10.** `set()` while a resource loads drops the load: it says "this is the answer" (the JSDoc of `set`, `resource.ts:567`). `update()` leaves the load running, and does nothing where no answer is kept. The missing middle is a feature, in Phase 13.
- **D-61, D-55, D-56, C-11.** Settled, with the reason in `DESIGN.md` or `docs/limits.md`.

Criterion 2 of "Before 1.0" is open until the fifteen are fixed or written down as known.

## Phase 13 — features that the ports asked for (2027-01-01, not started)

From section 4 of the same report, with what is built left out: `keyed`, `pages`, `isOld`, `refetchOnReconnect` and `max: 0`. What belongs to getby is in its plan: requests offline and in order, a request that outlives its reader, writes that patch, and the small ones of its client. In order of worth. Each is new public API, so criterion 1 of "Before 1.0" is open until it is shipped or dropped.

| # | ids | feature | owner first | work | review |
| :-- | :-- | :-- | :-- | :-- | :-- |
| 1 | U-11, D-4, D-32 | A read that follows the values of a render | yes | design Fable, high; build Opus, high | Fable, high |
| 2 | D-38, C-4, C-10, U-12 | Small ones of `resource` | yes: the names | Sonnet, high | Opus, high |
| 3 | U-8, D-13, D-17 | `persisted`: no other tabs, a storage of the app's, write now | yes | Sonnet, high | Opus, medium |
| 4 | C-1 | Rune files under plain Node | yes | Opus, medium | Opus, medium |
| 5 | D-25, D-53, U-5 | More on a `keyed` family | yes | Opus, high | Fable, medium |
| 6 | U-24, D-10, D-12, D-14, C-14 | Four gaps in the docs | no | Sonnet, medium | none |

1. **A read that follows the values of a render.** `useFactory` runs once (`packages/react/src/react/runes.ts:1367`), so a resource in it keeps the first value of a prop, and a hook cannot give its caller a `key`. *Without it:* one app put a query helper under all its data hooks, another read everything by key with `keyed` and wrote a hook of 10 lines that keeps the list of the key before. *Proposed:* `useFactory(create, [deps])`, which makes a new instance when a dep changes, and `keepPrevious` from one key of a family to another. *Risks:* an instance made in a render that is thrown away, effects of the old instance, the frame between the two, and deps that are new objects on each render. Vue and Angular have no such gap: a source there follows a prop.
2. **Small ones of `resource`.**
   - `ensure()`: what is fresh, else the request that runs, else a new one (D-38). *Without it:* an app looked at `loading` and kept the promise itself. *Risk:* as under D-38 above.
   - `refetch()` that gives the answer, as `load()` does (C-4); today it is a `Promise<void>` (`resource.ts:438`). *Risk:* what it gives when it was replaced or failed. Saying it in the docs is the least.
   - A write that changes what is kept, or makes it, and leaves the load running (C-10). *Without it:* an app asked `loading` in a helper to choose `set()` or `update()`. *Risk:* the load then replaces the write with an answer from before it, which has to be chosen on purpose.
   - `refetchInterval` (U-12), for bound resources too. *Without it:* a timer that an app had to correct twice, for a slow answer and for ten readers. *Risk:* hidden tabs, one timer for each resource and not for each reader, a request slower than the interval.
   - A flag for a failed `more()` is D-31 above, and a field that says "this is the answer of the source before" (U-18) is M72.
3. **`persisted`.** `{ tabs: false }`, so that a tab keeps its own value until it is loaded again; `storage` as an object with `getItem`, `setItem` and `removeItem`, such as a cookie; and a method that writes now. *Without it:* one app gave `persisted` up for its main store, another wrote a class for a cookie. Today the options are `storage`, `serialize`, `deserialize`, `version` and `migrate` (`persisted.ts:14`). *Risks:* a storage object is a key of `live` and must be the same one each time; two instances in one page should still hear each other with `tabs: false`; a cookie is there on a server, where `persisted` shows its fallback.
4. **Rune files under plain Node.** A loader `@re-runes/react/node`, or a public synchronous `transform(code, filename)`. The transform is synchronous already (`packages/react/src/transform/index.ts:130`) and is not exported; the scan of imports is not. *Without it:* a loader of 80 lines on `vm`, without source maps. *Risks:* a public `transform` freezes its options and its result; a loader has to do without the scan, or do it in step. The test switch of C-2 belongs to the same piece of work.
5. **More on a `keyed` family.** `keys()` or entries, `delete(key)`, and a family of plain state or a selector, so that a reader of one part does not render for the others. Today there are `of`, `get` and `values` (`keyed.ts:15`). *Without it:* one family for each type of thing, and hooks that render for every change of a shared record. *Risks:* `delete` of a member that is read leaves two for one key (R-2); a family of state has no reader that leaves, so nothing says when it may go. Fix U-5 first, which may make the second half needless.
6. **Docs.** How to publish a library that was built with the plugin, with the peer range that compiled output needs (`@re-runes/react/internal`, U-24); which rules of `eslint-plugin-react-hooks` the runes trip (D-10); the cost of deep `$state` beside `$state.raw`, with numbers (5,000 nodes: a first render of 91 against 7 ms; D-12, C-14); `===` with a value that was put into deep state (D-14), for who comes from another library.

**Not to add:** the bridge to TanStack Query and the helper that hears drops by key which a port wrote for itself (`followKeys`): both are code of a migration, and go with it.

## Before 1.0 (2026-12-18)

The packages stay on 0.x until all of these hold. `1.0` is a promise that the public API does not break without a major version; the number of features is not the test. Until then a minor version may break, which is what 0.x tells users.

1. **`resource` is settled.** [PROPOSAL-resource.md](notes/PROPOSAL-resource.md) is either shipped, with tests in core, React, Vue and Angular, or dropped. No new public API is still being designed.
2. **No open bugs from the trials and audits.** [AUDIT.md](notes/AUDIT.md), the audit of 2026-12-18 and the trial logs (kept outside this repository) have no open item that changes behavior. Anything left is written down as known and not planned.
3. **The public API is listed and frozen.** One page lists what 1.0 promises: the rune syntax, what the transform emits and what it needs from the runtime, the exports of each package, and the options of the bundler plugins and the ESLint plugin. Anything not on the list is internal and may change.
4. **A path from 0.x.** Each breaking change since 0.1 is in the changelog, and any rename or removal still pending is done before 1.0, not after it.
5. **Used outside this repo.** At least one project that is not an example here has used it for a while on a real release (the trial ports count only if they ship), and what it found is fixed.
6. **All checks pass on all three frameworks:** `npm run build`, `npm test` and `npm run typecheck`, and the CI workflow (`.github/workflows/ci.yml`), which also runs the examples' Playwright tests.

When these hold, the first stable version is 1.0.0 for all packages, as they share one version.

What is left for each criterion, as milestones M52 to M60 with the model and effort for each step: section 7 of [AUDIT-PLAN-2026-12-19-0.13.0.md](notes/AUDIT-PLAN-2026-12-19-0.13.0.md) (2026-12-28).

## Decisions

Decided (2026-12-07):

- **License:** MIT.
- **Minimum React version:** 19 only (`peerDependencies: { "react": "^19" }`).
- **Package manager:** npm.

Decided later:

- **When to go public:** at M11. The repo is public and the package is published (see M11).

Decided (2026-12-12), for Phase 5:

- **Every package is public**, `@re-runes/core` included. It is published and not bundled into the framework packages, so a fix to core is one release and there is one copy of the runtime.
- **React moves to `packages/react`**, as the other frameworks will. Its name and `exports` stay.
- **One version for all packages** (a changesets `fixed` group). Assumed, to be changed if it gets in the way.
- **The transform is not split for Vue** (M22, 2026-12-12): less than half of what a Vue emitter needs is shared with React's. `packages/vue` has its own. The class-field analysis is split out when Angular needs it (M24), with two users.
- **Vue and Angular start with a spike** and go on only on a go.
- **Stay on 0.x until the criteria in "Before 1.0" hold** (2026-12-18). 0.11 after 11 days is the pace of the work, not a sign of a small project.
- **Which reactivity Vue and Angular use** (M22 and M24, 2026-12-12): the framework's own for `$state`, `$derived` and `$effect`, and a bridge for what core's graph builds (a read by the framework also reads a version signal that a core effect bumps). In Angular, deep and shared state is core's proxy, followed through one signal per root. Not the other option for Angular (core's graph backed by Angular's signals): not needed.

Still open: nothing.
