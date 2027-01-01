# Plan: three real apps moved to re-runes and torioki

Written 2026-12-30 against re-runes 0.19.0 and torioki 0.31.1. The aim is not the three apps. It is what they show about the two libraries: what breaks, what cannot be replaced and why, and what is missing.

## 1. The apps

Each is a fork under `pavlovt`, cloned in `D:\work\ai\`, with `upstream` set to the original.

| | Umami | Chartbrew | Docmost |
| :--- | :--- | :--- | :--- |
| Folder | `D:\work\ai\umami` | `D:\work\ai\chartbrew` | `D:\work\ai\docmost` |
| Client code | `src/` | `client/src/` | `apps/client/src/` |
| Build | Next 16 (App Router, Turbopack in dev), React 19, TypeScript, pnpm | Vite 8, React 19, **JavaScript only**, npm | Vite 8, React 19, TypeScript, pnpm + nx |
| State today | zustand: 6 stores, 214 lines, read in 23 files, 32 `getState` | Redux Toolkit: 12 slices, 6,378 lines, 318 reducer cases, 281 `useSelector`, 711 `dispatch(` | jotai: 94 atoms (40 in `ee/`), used in 283 files, 123 `createStore`/`getDefaultStore` |
| Data today | TanStack Query: 214 queries, 58 mutations, 75 invalidations, 93 hook files | 144 `createAsyncThunk` around raw `fetch`, 139 more `fetch(` outside the slices, 65 `.unwrap()` | TanStack Query: 114 queries, 30 infinite, 134 mutations, 440 invalidations and `setQueryData`, 578 direct `queryClient.` uses, 12 optimistic writes |
| The API | 147 routes of the same Next app, REST | Express, REST | NestJS; **477 of 478 calls are `POST`**, reads too |
| Tests | 195 files (vitest), Playwright | 58 files, run with `node --test`, no bundler | 351 files (vitest), 211 outside `ee/` |
| Backend to run | Postgres | MySQL or Postgres or SQLite, Redis | Postgres, Redis |
| Licence | MIT | FSL-1.1-MIT | AGPL-3.0; `ee/` (706 of 1,709 files) under the Docmost Enterprise licence |

The numbers are counts of text matches made on 2026-12-30, good for size, not exact.

## 2. The owner's decisions (2026-12-30)

1. **Depth:** the stores and the data layer, in the whole app. zustand, jotai and Redux Toolkit become rune files. TanStack Query, the thunks and raw `fetch` become **`resource` of re-runes, bound to a torioki client** (`bind(api)` of `torioki/re-runes/react`), with torioki's `action` for writes and `stream` or `follow` for live changes. torioki's own `query` is used only where a resource cannot do the job, and each such place is a finding. Local `useState` stays, unless the file is rewritten anyway.
2. **Docmost's `ee/`** is migrated too, and **never pushed**: its licence forbids distributing it.
3. **Findings:** each gets a failing test and a line in the findings file. One that blocks the migration is fixed in the library at once. The rest wait for the owner after the report.
4. **Branch:** the work is on a branch `re-runes` of each fork. `main` stays equal to upstream.
5. **A missing feature for `POST` invalidation or infinite lists** that stops the rest is built first, in the library, and the work goes on: no stop for the owner (D1). Releases still wait for the owner.
6. **Three sessions,** one for each app, run at the same time. A fourth, the coordinator, does the library work (milestone L), R2, R3 and R4. The subagents are started as this plan says. The coordinator and the three app sessions run on Sonnet. Every step that names Fable is run by a subagent on the Fable model at the effort of the step. So are the judgment parts of the coordinator: the design of a new feature (before Opus builds it), the reading of each library diff (L2) and the report (R3). If the Fable limit is hit, Opus.
7. **torioki is renamed to `getby`, with the npm package `getby.js`** (npm refused `getby` as too similar to `gatsby` and `retry`; only the package name has the `.js`), after the three ports are done and the library fixes are in, and before anything about the ports is published (step R3a). Until then every session keeps using `torioki`.

## 3. Rules for every step

- **The libraries are installed as a user gets them:** from npm, at the published version. After a blocker is fixed, the fork uses a tarball of the fixed build (`npm pack`) until the owner releases it; the report lists every such place.
- **No release without the owner's word.** A fix in re-runes follows its `CLAUDE.md`: the test that fails first, the hostile matrix for a new way to follow state, both transforms checked, a changeset. A fix in torioki follows torioki's.
- **Findings file:** each app session writes `MIGRATION-FINDINGS.md` in its fork (ids `U-1`, `C-1`, `D-1`), and the coordinator joins them in `notes/MIGRATION-FINDINGS.md`. One entry as it is found: an id, the library, the app and file, what happened, the smallest input that shows it, the path of the failing test, whether it blocked, and what was done (fixed, worked around how, or left).
  Three kinds, kept apart: **bug** (the library does the wrong thing), **cannot replace** (the app needs what the library does not have, with the reason and the change that would make it possible), **rough** (it works, but the code got worse than before, or the docs led the wrong way).
- **Never weaken the app to make the port pass.** A behaviour that is lost is a finding, not a deletion. A test of the app that is rewritten keeps what it checks.
- **One writer for a set of files.** Agents work in batches by folder that do not overlap. Library fixes go one at a time.
- **The first of each kind is written by hand, the rest follow it.** The first store, the first query, the first write and the first live feed of each app are done in the main session and become that app's `MIGRATION.md` (the pattern, in the fork). The bulk steps follow that file and stop at whatever does not fit it: what does not fit is reported, not forced.
- **`NOTES.md`** in the root of re-runes holds the step in work, the decisions and what did not work, and is read after a compaction.
- **Commits:** on `re-runes` in the fork, a finished and checked step each. Pushed as the global rule says. For Docmost see D0.
- If the Fable limit is hit, Opus continues the same step, and the report says where.

**Agents and effort.** "Fable" is the main session. "Opus" and "Sonnet" are the helper agents of those names, and "reader" is the Haiku helper for reading only. The effort is the one the step is run at.

## 4. What is expected to break

Written before the work, so that the report can say which guesses were right. Each is tried on purpose in its app.

| # | App | The case | Why it is a risk |
| :--- | :--- | :--- | :--- |
| X1 | Docmost | Every read is a `POST` with a body | torioki keeps a `POST` only with `cache` options, keyed by a hash of the body. Nearly the whole app runs on what is a side path today. |
| X2 | Docmost | A write to `/pages/update` must make `/pages/info` old | torioki drops by method and URL. With RPC paths the URL of a write says nothing about the reads: every write needs `invalidates` or tags by hand. 440 places. |
| X3 | Docmost | 30 `useInfiniteQuery` | Neither library has a list that grows page by page. The docs send the reader to TanStack Query. The first candidate for a new feature. |
| X4 | Docmost | 578 direct uses of `queryClient` (`setQueryData` on lists, trees and counters after a socket event) | A resource has `set`, `update` and `for`; whether they reach an answer of *another* source value from outside a component, and many at once, is not known. |
| X5 | Docmost | Suspense (19 places) | torioki and `resource` have none. |
| X6 | Docmost | `atomFamily` (23), `selectAtom`, `atomWithStorage` (11), a jotai store used outside React (123) | A family is a `Map` of state by key, with the question of when an entry is dropped. `persisted` has to match what `atomWithStorage` wrote, or the user's settings are lost on the first load. |
| X7 | Docmost | socket.io events and Yjs beside the cache | `follow` was built for an event stream of torioki; a socket of the app is another source. |
| X8 | Umami | Stores read `localStorage` at import (`getItem(...) \|\| default`) in a Next app | On the server there is no storage: the first render differs from the browser's. Invariants on the server and on hydration. |
| X9 | Umami | Turbopack in dev and in build, Next 16.4 | The Turbopack rule is the newest way in. 116 client files, 64 pages. |
| X10 | Umami | `getState()` and `setState()` outside React (54), `produce` of immer on state | A proxy given to immer, or read outside a component, in a handler or a timer. |
| X11 | Umami | React Compiler: in the dependencies, not switched on | Switched on for the port, with `panicThreshold: 'all_errors'`, as the hardest setting. |
| X12 | Umami | `tsup` builds a components package from `src` | Rune files in a library build, through the esbuild plugin, which is "only tested by building a small app". |
| X13 | Chartbrew | No TypeScript | Nothing but the tests says a rune was misused. What do the dev warnings and the ESLint plugin catch in `.jsx`? |
| X14 | Chartbrew | Tests import slices with `node --test`, with no bundler | A `.rune.js` file is not compiled there. There is no loader for Node: a candidate for a feature. |
| X15 | Chartbrew | State handed to other code: `cloneDeep` of lodash, ECharts options, `JSON.stringify`, drag and drop | A proxy, or a frozen snapshot taken in render, given to a library that writes to it or compares by identity. |
| X16 | Chartbrew | 2 class components that read the store | A class has no hooks and no runes in render. |
| X17 | all | Sign-out, another user, a token that is renewed | An answer of one user shown to the next: torioki's `scope`, and module state that outlives the session. |
| X18 | all | Size and speed | Bundle size, time to the first screen and memory after 200 navigations, before and after. |

## 5. The milestones

The three apps run at the same time, one session each, since they share no files. An app session does not edit re-runes or torioki: it sends a blocker to the coordinator, with the smallest input that shows it, and goes on with what does not depend on it. The baseline and the findings of each app are in its own fork (`MIGRATION-BASELINE.md`, `MIGRATION-FINDINGS.md`).

**Ports,** so that the three do not collide with each other or with the Hino containers that run (5432, 6379, 6391, 8035, 1035, 9000, 9001, 55449): Umami uses 31xx (app 3100, Postgres 3132), Chartbrew 32xx (client 3200, API 3201, database 3232, Redis 3279), Docmost 33xx (client 3300, API 3301, collaboration 3302, Postgres 3332, Redis 3379).

### G: the ground

| Step | What | Agent, effort | Done when |
| :--- | :--- | :--- | :--- |
| G1 | **Each app runs as it is.** Docker services under a project name of their own (`mig-umami`, `mig-chartbrew`, `mig-docmost`, so that the Hino containers that run now are not touched), the `.env`, the database set up, a first user and enough seed data to fill every screen (Umami: two sites with events; Chartbrew: a project, a connection to its own database, a dataset, three charts; Docmost: two spaces, a tree of 300 pages, comments). The seed is a script in the fork, so that it can be run again. | Sonnet, medium | The three apps open in the browser with data, from one command each, written into the fork's `MIGRATION.md`. |
| G2 | **The baseline.** On `main` of each fork: the app's own tests, type check, lint and build, with the counts and what already fails; the size of the client bundle; and the measurements of X18. | Sonnet, low | `notes/MIGRATION-BASELINE.md` has the numbers of the three apps. |
| G3 | **The smoke flows.** A Playwright file for each app, outside its own test folder, that walks 12 to 20 flows which cross the state and the data: sign in, a list with a filter and paging, create, edit, delete, a setting that survives a reload, two tabs, sign out and in as another user. It passes on `main`. This is the before-and-after check of every later step. | Opus, high | The flows pass three times in a row on `main` of each fork. |
| G4 | **The inventory.** For each app, a list of every store, atom or slice with its readers, and every query, mutation and `fetch` with its URL, method, key, options and what it invalidates, as a table in the fork (`MIGRATION-INVENTORY.md`). The unusual ones are marked: polling, optimistic, infinite, dependent, Suspense, outside React. | reader, then Sonnet, medium to check the marked ones | Each row of section 4 has the list of files it is in. |

### U: Umami

| Step | What | Agent, effort | Done when |
| :--- | :--- | :--- | :--- |
| U1 | **The way in.** Branch `re-runes`. `withReRunes` in `next.config.ts`, the ESLint plugin, React Compiler switched on (X11). One torioki client in `src/lib/api.rune.ts` with the auth header and the share token, `torioki/next` for the server side, and `bind(api)`. | Fable, high | `next dev --turbo` and `next build --turbo` run with one rune file in use. X9 is answered. |
| U2 | **The six stores, by hand.** Each becomes a `.rune.ts` with the same exported functions, so that the 23 readers change little. The values from `localStorage` become `persisted`, reading the keys that exist (X8). `getState` and `produce` are replaced (X10). The store tests are rewritten. | Fable, high | No import of `zustand` or `immer` is left. The smoke flows pass. A setting made before the port is still there after it. |
| U3 | **The pattern for data.** By hand: one plain query, one that follows a filter and a date range, one paged list, one with `refetchInterval`, one write with its invalidation, one dependent query. Written down in `MIGRATION.md` with the old and the new side by side. | Fable, high | The six cases work, and the pattern says what to do with a case that is not one of them: stop and report. |
| U4 | **The 93 query hooks and their readers,** in batches by folder (`websites`, `reports`, `teams`, `users`, `boards`, `admin`, the rest), each batch a commit with the smoke flows green. | Sonnet, medium, one batch at a time | No import of `@tanstack/react-query` is left, and the provider is gone. Each case that did not fit is in the findings file. |
| U5 | **The components package** built by `tsup` (X12). | Sonnet, medium | It builds and an app that imports it works, or the finding says why not. |
| U6 | **Check.** The app's tests, type check, lint, build, the smoke flows, and the measurements of G2 again. | Sonnet, low | The numbers are in the baseline file beside the old ones. |

### C: Chartbrew

| Step | What | Agent, effort | Done when |
| :--- | :--- | :--- | :--- |
| C1 | **The way in.** Branch `re-runes`. `reRunes()` before `react()` in `vite.config.js`, the ESLint plugin beside oxlint or in its place for rune rules (X13). One torioki client in `client/src/api.rune.js` with the token as a `headers` function, and `bind(api)`. How a `.rune.js` file is run by `node --test` (X14): tried first, since 58 tests depend on the answer. | Fable, high | The dev server and the build run. X14 has an answer: a way that works, or a blocker with its fix in re-runes. |
| C2 | **The pattern,** by hand, on the smallest slice with every kind of case (`savedQuery` or `template`): the state, a thunk that reads, a thunk that writes and changes the list, `.unwrap()` with its `try`, a selector, and the `loading` and `error` fields that the slice kept by hand and that a resource now has. Then `ui`, the slice with no server. | Fable, high | `MIGRATION.md` of the fork has the pattern. The app runs with two slices gone and ten left, the two worlds side by side. |
| C3 | **The middle slices:** `alert`, `chartTemplate`, `integration`, `connection`, `team`, `user`, each with its readers, one commit each. | Sonnet, medium | Each slice file is deleted and its tests pass in their new form. |
| C4 | **The three large slices:** `project` (968 lines), `dataset` (1,191), `chart` (1,267). Each is read first and cut into parts that are moved one at a time. These hold the cases of X15: chart options given to ECharts, `cloneDeep`, live updates of one chart inside a list. | Opus, high | As C3. Every place where a snapshot or a proxy had to be unwrapped for another library is in the findings file. |
| C5 | **The 139 `fetch(` outside the slices,** and the two class components (X16). | Sonnet, medium; Opus, high for the two classes | No raw `fetch` to the API is left outside `api.rune.js`. |
| C6 | **Remove** `@reduxjs/toolkit` and `react-redux`, the provider and `reducers/`. Then the check of U6. | Sonnet, low | No import of either is left. The numbers are in the baseline file. |

### D: Docmost

| Step | What | Agent, effort | Done when |
| :--- | :--- | :--- | :--- |
| D0 | **Two branches, one of them local for ever.** `re-runes` holds the AGPL part and is pushed. `re-runes-ee` is cut from it, holds the changes to `apps/client/src/ee/` and `packages/ee`, and can never be pushed: its push remote is set to a name that does not exist, and a `pre-push` hook of the clone refuses any push whose diff against `upstream/main` touches an `ee` path. On `re-runes`, `ee/` still reads the old atoms and hooks, so a thin layer keeps their names alive there (D6 removes it on the local branch only). | Fable, high | A push of `re-runes-ee` fails, tried once. `git diff upstream/main re-runes --stat -- '*/ee/*'` is empty. |
| D1 | **The client and the hard questions, before any bulk work.** One torioki client over the app's axios instance's job (cookies, the redirect on 401, the workspace header). Then, each by hand on one real feature: a `POST` that reads (X1), a write that makes reads old (X2), an optimistic write, a `setQueryData` from a socket event (X4, X7), a Suspense boundary (X5), and one infinite list (X3). | Fable, xhigh | Each of X1 to X5 and X7 has an answer: the pattern in `MIGRATION.md`, or a finding. If X2 or X3 needs a new feature before the rest can go on, it is asked of the coordinator and built first (L2), without stopping for the owner. |
| D2 | **The atoms outside `ee/`** (54): plain atoms and `atomWithStorage` to rune files and `persisted`, reading what is stored today (X6); the 123 uses of a store outside React. | Opus, high | No import of `jotai` is left outside `ee/` and the layer of D0. |
| D3 | **The data layer outside `ee/`,** by feature folder (`auth`, `user`, `workspace`, `space`, `page` and its tree, `comment`, `search`, `share`, `attachment`, `notification`, the rest), one commit each with the smoke flows green. | Sonnet, medium, one batch at a time; Opus, high for `page` and its tree | No import of `@tanstack/react-query` is left outside `ee/` and the layer. |
| D4 | **The 211 tests outside `ee/`** that mock atoms or the query client, kept in what they check. | Sonnet, medium | The count of tests is the baseline's, and they pass. |
| D5 | **Check** as U6, on `re-runes`, with `ee/` running on the layer. This also answers how re-runes and torioki live beside jotai and TanStack Query in one app. | Sonnet, low | The numbers are in the baseline file. |
| D6 | **`ee/`, on `re-runes-ee`:** the 40 atoms with their `atomFamily` (X6), the rest of the 30 infinite lists and of the queries and mutations, the 140 tests. Then the layer of D0, jotai and TanStack Query are removed. | Sonnet, medium, by folder; Opus, high for `base` (formulas, views, drafts) | No import of `jotai` or `@tanstack/react-query` is left in the client. The check of U6 passes on this branch. Nothing of it is pushed. |

### B: breaking it on purpose

After each app is done, on that app. Each attack that gets through becomes a finding with a failing test in the library, and, for re-runes, an entry in the hostile matrix.

| Step | What | Agent, effort | Done when |
| :--- | :--- | :--- | :--- |
| B1 | **The render:** `StrictMode` on, React Compiler on and off, a state change inside a transition and under a Suspense boundary, a component that unmounts while its request is in flight, a list of 10,000 rows (Docmost's tree, Umami's events table) with one row changed. | Opus, high | Each case has a result: holds, or a finding. |
| B2 | **The server and hydration** (Umami): persisted values that differ from the defaults on the first load, two requests at once with different users, a write to module state during a request. | Opus, high | As B1. |
| B3 | **The network,** through Playwright's routes: slow answers that arrive in the wrong order, a failure in the middle of a write with rollback, offline and back, a 401 in the middle of a page, the same request from ten components at once. | Opus, high | As B1. |
| B4 | **The session:** sign out and in as another user without a reload, a token renewed while queries are on screen, two tabs with a write in one (X17). | Opus, high | No answer of the first user is on screen or in storage for the second. |
| B5 | **Time and memory:** 200 navigations with the heap measured at the start and the end, the dev server edited while it runs (a rune file, a component that reads it, a file moved), and the production build with source maps. | Sonnet, medium | The numbers are in the baseline file; a leak or a broken reload is a finding. |
| B6 | **A hunt with fresh eyes:** the `qa-bug-hunter` hunt over the diff of each fork, told nothing of the above. | qa-bug-hunter, its own setting | Its confirmed bugs are sorted: the port's mistake (fixed in the fork) or the library's (a finding). |

### L: the blockers in the libraries

Not a phase: it happens when a step stops. Each is one commit in re-runes or torioki, by its own rules.

| Step | What | Agent, effort | Done when |
| :--- | :--- | :--- | :--- |
| L1 | The smallest input that shows the blocker, as a test that fails in the library. If it passes, the fault is the port's and the finding is dropped. | Opus, high | The test fails for the stated reason. |
| L2 | The fix, with the checks of that repository, and the decision in `DESIGN.md` if it settles a question. A fix that adds public API is not made: it is a proposal in the findings file, and the app is worked around or the step waits for the owner. Excepted: the features of decision 5, which are made. | Opus, high; Fable reads the diff before the commit | The suite, type check, lint and size pass. |
| L3 | The fork takes the fixed build as a tarball and the step goes on. | Sonnet, low | The step that stopped is green. |

### R: the review and the report

| Step | What | Agent, effort | Done when |
| :--- | :--- | :--- | :--- |
| R1 | **An independent review of each port,** by a reader that did not write it and is given the diff and the app, not the conclusions: is behaviour lost, is a test weakened, is a workaround hiding a library fault, is the new code what the docs of the two libraries would have led a user to write. For Docmost the public branch and the local one. | Opus, xhigh, one per fork | Every remark is answered: fixed, a finding, or declined with the reason. |
| R2 | **A review of the findings:** each one is run again from its failing test on the released versions. One that does not fail is dropped. Duplicates across the apps are joined. | Opus, high | The findings file has only what can be shown. |
| R3 | **The report,** `notes/MIGRATION-REPORT.md`, with a short page for the owner first. Its parts are in section 6. | Fable, high | The owner can decide from it what to fix, what to build and what to decline. |
| R3a | **The rename to `getby`** (decision 7): the package, its entry points and the names that carry the old one, the GitHub repository, the docs and the website, the mentions in re-runes and in Hino's guides, then the three forks, which are checked again. The npm name is to be held by a placeholder (`getby.js@0.0.1`, the public repository `pavlovt/getby`, folder `D:\work\ai\getby`, 2026-12-30), so the first real version is above 0.0.1, and the placeholder repository has to be renamed out of the way before `pavlovt/torioki` can take its name (the owner's word first). The old npm package is marked deprecated at the owner's word. `getby.js@0.0.1` is published, and its trusted publisher on npm names `pavlovt/getby` and `publish.yml` with `npm publish` allowed (set up by the owner, 2026-12-30), so torioki's publish workflow works once the code is in that repository; the workflow's `torioki-*.tgz` changes with the name. | Opus, high; Sonnet, medium for the forks and the docs | No `torioki` is left but the deprecation notice and the changelog; the checks of the library and of the three forks pass on `getby.js`. |
| R3b | **The three forks move to the released `getby.js` 0.32.0** (added 2027-01-01, not started). On each `re-runes` branch, replace `torioki` (the npm version or the local tarball) with `getby.js` `^0.32.0`, and rename the imports and identifiers by "From torioki" in getby's `docs/coming-from.md`. Stored caches and cookies start empty under the new names: check what each app expects to keep. The re-runes packages stay on what the fork uses now. Then the type check, the tests, the build and the smoke run, and push (never Docmost's `ee` branch). **Docmost is paused: it waits for the owner's "go".** Before R4. | Sonnet, medium, one session for each fork | No `package.json` or source file names `torioki`; each app passes what it passed before. |
| R4 | **What stays:** the three `re-runes` branches pushed, each with its `MIGRATION.md`; a page in the docs of re-runes and of torioki that links them as real ports, with what was learned (and the website, as the global rule on documentation says). Asked of the owner before it is done, since it publishes. | Sonnet, medium | The live pages show the links. |

## 6. What the report holds

1. **The short answer:** can a real app of this size be moved, at what cost, and what stood in the way.
2. **For each app:** what was replaced and by what, in numbers (files touched, lines before and after in the state and data code, libraries removed, bundle size, the measurements of X18, tests before and after).
3. **What could not be replaced.** For each: where, why, what was done in its place, and the change to re-runes or torioki that would make it possible, with its size and whether it is recommended.
4. **Bugs,** by library and by weight, each with its failing test, and which were fixed on the way.
5. **Rough places:** where the port was correct but worse to write or to read than before, and where the docs led the wrong way.
6. **New features, in order of worth,** each tied to the findings that ask for it and the number of places in the three apps that needed it. The guesses of section 4 with the result of each.
7. **The review's verdict** on each port, and what the review found that the work had missed.
8. **What was not done or not checked,** and why.

## 7. Size of the work

This is many sessions, not one. A rough split: the ground a tenth, Umami a tenth, Chartbrew a quarter, Docmost two fifths, the breaking and the report the rest. Stops for the owner: a blocker that needs new public API other than the two of decision 5, a release, and R4.
