# re-runes — roadmap

How to build everything in [DESIGN.md](DESIGN.md), milestone by milestone.

Rules for every milestone:

- Run its **Done when** checks as you reach them. Don't start the next milestone while one fails.
- When a milestone settles a design question, write the decision into DESIGN.md in the same commit.
- Tests come with the code, not after it.

## Phase 1 — go/no-go (M0–M4)

The aim is to prove the risky parts work before building everything: tracking which state a component reads during render, the code transform, React Compiler compatibility, and Next.js loader order. If M2 or M4 fails, stop and revisit the design.

### M0 — Repo setup

- `package.json` for the single package `re-runes`, ESM + CJS output, `exports` map with entries `.`, `./internal`, `./next`, `./vite` (empty stubs for now).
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

- Rewrite files that import from `re-runes` or from a `*.rune` path; skip all others (text check before parsing). Runes outside components and hooks only in `*.rune` files.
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

- `re-runes/next`: `withReRunes(config)` adds a webpack loader (`enforce: 'pre'`) and a `turbopack.rules` entry, and merges with existing config instead of replacing it.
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
- `react-server` export condition: a build where `$state` returns the plain value, `$derived` computes once, effects do nothing. The transform produces code that works with either build. (M4 added this build of `re-runes/internal`; left are `re-runes` itself, effects and the semantics.)
- Request-leak guard: writing to module-level state during server rendering throws in dev, warns in production.
- `$state.snapshot` output passes to a Server Action.

**Done when:** example app pages for each bullet pass Playwright in dev and production, webpack and Turbopack; a test shows two concurrent requests don't see each other's data in the guarded cases.

**Result (2026-12-08):** done. The guard throws in production too, instead of warning. With webpack, a Server Action's changes reach a Server Component only when the action is passed down from one, which is how Next.js bundles actions. Details in `DESIGN.md`, "Decisions from M7".

### M8 — Other bundlers

- Move the transform hookup to `unplugin`; `re-runes/vite`, plus `/rollup`, `/esbuild`, `/rspack`, `/webpack` entries.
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

**Result (2026-12-08):** done. The pages are in `docs/`; `test/docs.test.ts` type-checks and compiles every sample and checks the links. A new `create-next-app` app worked by following the getting-started page, with the packed package, in `next dev` and `next start`. The Vite page was not tried on a new app.

### M10 — Website

- A re-runes section on <https://pavlovt.github.io/>, at `/projects/re-runes/`, following the layout of the other projects there (repo `pavlovt/pavlovt.github.io`, branch `master`), and linked from the home page and navigation.
- Landing page: what re-runes is, a short example, install steps, links to the docs, GitHub and npm.
- The full documentation from M9, with a sidebar, syntax highlighting, links between pages, light and dark theme, and a layout that works on phones.
- The pages are generated from `docs/` in this repo by a script, so the docs are written in one place only.

**Done when:** the generated site, previewed locally, has every page from `docs/` with no broken links and is readable on a phone-sized screen; the user has approved it and it is live. npm and GitHub links work only after M11, so until then the site says "not released yet".

**Result (2026-12-08):** built and previewed, **not live**. `npm run website -- <folder of pavlovt.github.io>` writes the section; the home-page card, navigation links and cover were added there by hand and left uncommitted. Waiting for the user to approve, commit and push.

### M11 — Release 0.1

- `package.json` metadata, `files`, `sideEffects`, provenance.
- Versioning with Changesets, publish workflow in GitHub Actions (npm token as a repo secret, set up by the user).
- Check bundle size of the runtime and record it.
- Make the repo public and publish to npm (user's decision and action).

**Done when:** `npm pack` contents reviewed, install from the packed tarball works in both examples, the user has approved publishing.

**Result (2026-12-08):** prepared, **not published**. The tarball (`dist`, README, LICENSE, `package.json`; 135 kB packed) passed the tests of both examples when installed into them. Runtime, minified and gzipped, without React: 3.8 kB for a component with one `$state`, 6.3 kB with everything (6.9 kB after the later features, and 8.4 kB with `re-runes/reactivity`). The publish workflow is started by hand; what is left for the user is in [RELEASING.md](RELEASING.md).

## Phase 3 — later

In rough priority order:

1. `$inspect` (dev-only). **Done (2026-12-08):** `$inspect(…)` and `.with(fn)`; `$inspect.trace` is not included. In a component it logs when an effect would run, so that values from props and from state are never mixed; elsewhere right after the write.
2. Reactive `Map`, `Set`, `Date`, `URL` (Svelte's `svelte/reactivity`). **Done (2026-12-08):** `ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL` and `ReactiveURLSearchParams` from `re-runes/reactivity`.
3. `$effect.tracking`. **Done (2026-12-08):** true while an effect or a derived runs, false in a component's own render.
4. Per-request stores for Next.js (provider or React `cache()`). **Done (2026-12-08):** `createContextStore(factory)` returns a provider and a hook; React `cache()` works for Server Components. Both are tested in the Next.js example with concurrent requests.
5. Writable `$derived` (Svelte 5.25+ allows overriding a derived value). **Done (2026-12-08):** variables declared with `let`, and class fields. In a component, a change of a prop that the derived uses resets it too.
6. ESLint plugin (e.g. flag snapshot mutation, factory calls in render). **Done (2026-12-08):** `re-runes/eslint` with `no-factory-in-render`, `no-shared-call-in-render` and `no-snapshot-mutation`.

## Decisions

Decided (2026-12-07):

- **License:** MIT.
- **Minimum React version:** 19 only (`peerDependencies: { "react": "^19" }`).
- **Package manager:** npm.

Still open:

- **When to go public:** at M11, or earlier to get feedback.
