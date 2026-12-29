# re-runes

Svelte 5 runes (`$state`, `$derived`, `$effect`) for React, Vue and Angular: a compile-time transform and a
small runtime. The repository is `pavlovt/re-runes`, with five public packages under `packages/`.

This file has what a new session gets wrong without it. The design and its reasons are in `DESIGN.md`: read the
section named below before you change that part, and do not copy it here.

## Commands

- This is an **npm** workspace, not pnpm: `npm run build`, `npm test`, `npm run typecheck`, `npm run lint`,
  `npm run size`. All pass before a commit.
- **Build before you test.** Some tests read `dist` and fail with "run npm run build" when it is from another
  version.
- One package: `npm test -w @re-runes/react`. One file: `npx vitest run test/docs.test.ts` in the package's
  folder.
- `npm run size` is a budget for each package. Raise a budget in `scripts/size.mjs` on purpose, in the change
  that grows the package.

## Rules that must hold

- **The 11 invariants of `DESIGN.md`, "Invariants".** They are where a passing suite and a clean type check say
  little: concurrent React, the server, hydration, cleanup, memory, and the syntax cases of the compiler. Check
  the ones that apply before a change in that area, and add the test that the rule names.
- **A fix starts with a test that fails.** A finding whose test passes before the change is dropped.
- **A new way to follow state, or a new situation that broke one, goes into the hostile matrix**
  (`packages/react/test/react/runes/hostile.test.tsx`), which runs with and without React Compiler.
- **`@re-runes/core` imports no framework.** A framework package tells it what it needs (`setHydrating`,
  `setRenderCheck`, `setServerRenderCheck`, ...).
- **Our transform runs before React Compiler**, which then sees only ordinary hook calls. Generated code must
  compile under it with `panicThreshold: 'all_errors'`.
- **Every module-level singleton has a story for two copies of the package** (ESM and CommonJS in one process):
  `DESIGN.md`, "Two copies of a package".
- **A milestone that settles a design question writes the decision into `DESIGN.md` in the same commit**
  ("Decisions from M..").

## Decisions that look like mistakes

Each was chosen on purpose. Do not "fix" one. The reasons are in `DESIGN.md`.

- **Two transforms, kept apart:** `packages/react/src/transform` (rewrites a Babel tree) and
  `packages/transform` (edits text, for Vue and Angular). About 45 lines are the same on purpose. A bug found in
  one is checked in the other.
- **No Babel plugin and no SWC plugin.** The transform is plugged in through the bundler (`unplugin`, a webpack
  loader and a Turbopack rule).
- **No `try/finally` in a generated component**: React Compiler gives up on it. `withRunes` is outside the
  compiled function for that reason.
- **Render mode is read from React's internal dispatcher**, read-only and never patched, with a fallback when
  it is absent.
- **During a render, state is read as a frozen snapshot**, so `todo.done = true` on an item taken in render
  throws in development. This is the known difference from Svelte, not a bug.
- **Vue uses Vue's own reactivity** (`ref`, `reactive`, `computed`), not core's graph. **Angular uses native
  signals for primitives and core's proxy for objects.** What core builds (`ReactiveDate`, `persisted`, ...)
  reaches both through a bridge.
- **Angular's way in is a wrapper builder that patches `ts.sys.readFile`**, not a plugin: Angular runs plugins
  after its own compiler.
- **`class Transform` is one file of about 1,900 lines**, and `proxy.ts` keeps its loops. Both were looked at and
  left ("Decisions from M37").
- **`docs/` is flat, with a framework prefix** (`vue-forms.md`): a folder would break the links on npm and
  GitHub.

## Where to read

- `DESIGN.md`: "How it works" for the transform and the runtime, "Decisions from M.." for why, "Known limits",
  "Invariants".
- `ROADMAP.md`: the milestones and what is done. `notes/`: the audits and their plans, and
  `BREAKING-SINCE-0.1.md`.
- `docs/limits.md`, `docs/vue-limits.md`, `docs/angular-limits.md`: what does not work. Keep them true.

## Documentation and releases

- A sample in `docs/` is checked by the package that its import names (`packages/*/test/docs.test.ts`).
- A change that users will notice comes with a changeset (`npx changeset`). All packages share one version (a
  `fixed` group): never edit a version in a `package.json` by hand.
- Releasing is in `RELEASING.md`: `npx changeset version`, `npm install`, `npm run build`, commit, push, then the
  **Publish** workflow is started by hand. It publishes to npm and pushes a tag for each package
  (`@re-runes/react@0.15.0`). A new package is published once by hand first.
- The website: `npm run website -- D:\work\pavlovt.github.io`, after `changeset version`, then commit and push
  that repository.
