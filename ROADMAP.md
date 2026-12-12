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

Folder `src/core/`. A small push-pull reactive graph:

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

Folder `src/react/`. Write the code the transform will later generate **by hand**, to test the runtime in React first.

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

Folder `src/transform/`. Parser: `@babel/parser` + `@babel/traverse` + `@babel/generator` internally (mature, gives source maps; the user never configures Babel). Revisit oxc only if speed is a problem.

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

**Result (2026-12-08):** done. The pages are in `docs/`; `test/docs.test.ts` type-checks and compiles every sample and checks the links. A new `create-next-app` app worked by following the getting-started page, with the packed package, in `next dev` and `next start`. The Vite page was tried on 2026-12-09 on a new `create-vite` react-ts app (Vite 8.4, TypeScript 7, the published 0.5.0): `tsc -b` and `vite build` pass, and in `vite dev` the counter, the derived value and the shared cart update on click, with no console errors.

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
- Measured with a script over every component and hook in both examples and `test/react/sources` that reads an exported `$state` object: 12 of 12 would narrow, and none falls back. Array reads (`todos.items.map`) are on a key of the object (`items`), so they narrow too.
- But every exported object there has a single key (`{ items }`, `{ names }`), because our own code follows the "split the state into several exports" advice. So narrowing would skip no render in this code, and the measured gain is zero. The gain is for stores with several keys, such as `$state({ user, theme, sidebarOpen })`, and for classes with several fields (`todoList.items` and `todoList.filter`), which Svelte 5 users write a lot. Class instances are subscribed as a whole today (`useShown` registers the instance's deep version), so the same narrowing should apply to their fields.
- Does not help: a list re-rendering when one item inside it changes (`todos.items` changes when one todo is toggled). `memo` rows still skip.
- Needs first: the transform and `src/react/runes.ts` changes for plain calls, methods and nested getters (Known limits) to land, since they touch the same hooks.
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

**Result (2026-12-08):** done, with one check missing. `devtools(state, { name })` in `@re-runes/react/devtools`: a snapshot per change, jumps, rollback, reset and commit applied back. The unit tests pass against a stub of the extension's API. **Checked with the real extension on 2026-12-09, in part.** In Chrome with Redux DevTools installed, on a new Vite app with the published 0.5.0, `devtools(cart, { name: 'cart' })` called `connect({ name: 'cart' })`, `init` with the state and `subscribe`, and each push to the cart called `send({ type: 'update items' }, state)` once, with no errors. **Not checked in a browser:** the panel itself (the list of entries, and a jump, rollback or reset made there), because the panel is browser UI that page automation cannot reach; the extension's standalone window cannot be opened either, since the browser tools refuse `chrome-extension://` URLs. **Checked against the extension's source on 2026-12-12** (reduxjs/redux-devtools, `main`): for an instance made with `connect`, a `DISPATCH` message reaches `subscribe` with the monitor's action as `payload` and `state` as JSON text, for `JUMP_TO_STATE` (the state at that index), `JUMP_TO_ACTION` (the state of that action) and `ROLLBACK` (the first, committed state); `COMMIT` and `RESET` carry no state (`nonReduxDispatch` in `packages/redux-devtools-app`, `connect` in `extension/src/pageScript/api`). That is what the stub in `test/devtools.test.ts` sends and what `devtools` reads, so a click in the panel is expected to work, but it is not tried. Decisions in DESIGN.md under "Decisions from M18".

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
- **For the build:** the spike attributed reads to the scope that began last. It needs one scope per render, and a test with StrictMode, Suspense and `startTransition`. The message needs wording; once per object and key. The prototype was a patch of about 190 lines to `src/core/proxy.ts` and `src/react/runes.ts`; it is not in the repo.

**Done when:** the warning exists with a test for each case it covers and a test that the cases above do not warn; the Vite and Next.js examples pass with the warning on; `limits.md` says which silent cases now warn and which still do not.

**Result (2026-12-09):** done, released as 0.6.0. The reads are recorded in `src/core/proxy.ts` (the `get` trap and `FieldSignal.get`, development only) and checked in `src/react/runes.ts` at the layout-effect commit. One session holds everything read from the first rune scope until the commit, and a read counts as followed if any scope of the session follows it, because a custom hook with runes is a scope of its own; this can miss a warning (a plain child that reads what its runes parent follows) but not give a false one. 9 tests in `test/react/runes/silent-gaps.test.tsx`, with and without React Compiler; the Vite example (23 tests) and the Next.js example in dev with webpack and Turbopack (56 tests) ran with the warning captured and gave none. The warning is once for each state and key for the life of the page.

### Conformance with Svelte's rune samples

**Result (2026-12-08):** done. `test/react/runes/svelte.test.tsx` ports 32 samples of Svelte's `runtime-runes` (state proxies, snapshots, deriveds, class fields) to React, with and without React Compiler. Samples that test Svelte's DOM, `bind:` or warnings are left out, and the header of the file lists them and each change made to a port. Two differences are documented: a cleanup reads a `$derived` as it is now, and a snapshot from render put into new state is a copy. The port also found a bug, fixed the same day: a plain object that holds itself, given to `$state` and rendered, overflowed the stack. Within one state tree, an object met again below itself now resolves to the proxy above it; two separate `$state` of one object stay independent.

### Released after M19

Not milestones of their own; details in [CHANGELOG.md](CHANGELOG.md).

- **0.4.1:** fix of the stack overflow for a self-holding plain object (see "Conformance").
- **0.4.2:** README banner, no code change.
- **0.5.0:** `batch(fn)` is exported; a component updates with what a method of an exported function reads (`useStore.getState()`); a cycle of effects is cut at the effect that writes. Property-based oracle tests of the graph came with it.

### Not planned

- **`await` in `$derived`** (Svelte 5.36): would map onto Suspense through `use()`, but overlaps the TanStack Query integration and needs its own design for transitions and server rendering. Revisit when users ask.
- **SvelteKit remote functions:** this is data loading, which Next.js Server Actions and TanStack Query already cover.
- **Undo history and MobX `reaction`:** done as a docs recipe, not a feature: [docs/recipes.md](docs/recipes.md) (2026-12-12). Both are a few lines with `$state.snapshot` and `untrack`, and `test/react/runes/recipes.test.tsx` runs the recipes.

## Decisions

Decided (2026-12-07):

- **License:** MIT.
- **Minimum React version:** 19 only (`peerDependencies: { "react": "^19" }`).
- **Package manager:** npm.

Decided later:

- **When to go public:** at M11. The repo is public and the package is published (see M11).

Still open:

- **Redux DevTools panel (M18):** a jump, rollback and reset made in the real panel, by hand. The calls to the extension and the shape of its messages are checked (see M18); only the click is not. Nothing in the code is expected to change.
