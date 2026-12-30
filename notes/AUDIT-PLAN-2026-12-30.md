# Plan: what the audit of 0.17.1 asked for

Written 2026-12-30 against 0.17.1 (commit `f022b35`). The findings, the gaps and the ideas are in [AUDIT-2026-12-30.md](AUDIT-2026-12-30.md). Everything in that report is planned here: nothing is left out, and nothing is declined.

The rules of `CLAUDE.md` hold for every step: a fix starts with a test that fails, a finding whose test passes before the change is dropped, a bug found in one transform is checked in the other, a decision goes into `DESIGN.md` in the same commit, and a change that users notice comes with a changeset.

## 1. What is planned, and where

| Item of the audit | What | Milestone |
| :--- | :--- | :--- |
| A-5, A-9 | A type check of what the shared compiler emits for Angular | M65 |
| A-1 (T7) | `typeof` of a rune variable in every type position | M65 |
| A-3 | `$inspect` at module level in Angular | M66 |
| SEC-5 | The `splice` with a spread in the devtools | M66 |
| Plan of 0.13.0, section 9 | The four Lows of `stop()` and cleanups in Vue and Angular | M66 |
| A-2, A-10 | A failed `load()` that the server can see | M67 |
| A-6, A-7 | `ng add` adds `provideRunesServer()` | M68 |
| A-8 | A warning when a server renders with no request guard | M68 |
| Open before 1.0 | `$inspect.trace` in Angular, `ReactiveMap.getOrInsert` in the types, `ReactiveValue` exported, frozen compiled output | M69 |
| A-4 | The size budgets | M70 |

Two releases: **0.17.2** after M66 (fixes only), **0.18.0** after M70 (new API and new behaviour of `ng add`). Each is made as `RELEASING.md` says, then the website. The Publish workflow is started by hand, so the owner is asked before each.

## 2. The milestones

### M65: the compiler's types for Angular (A-5, A-9, A-1)

The test comes first, because it is the failing test of A-1 and of whatever else it finds.

1. **A type check of compiled output.** A test in `packages/angular` that compiles a list of rune files with the Angular target and gives the outputs to one TypeScript program (one `createProgram` for all inputs, with the real types of `@re-runes/angular/internal` from `dist`), and expects no diagnostics. The list starts from the hostile list of the shared compiler (`packages/transform/test`), cut to the inputs that are valid TypeScript, plus the type positions below.
2. **A-1.** The input of the audit must fail in step 1: `typeof n` in a variable annotation, a parameter annotation, a return type and a `declare`. The likely cause, to confirm first: Babel's scope does not list a reference under a `TSTypeAnnotation`, so `binding.referencePaths` never has it (the alias and the generic argument, which are not under one, are rewritten). The fix: visit every `TSTypeQuery`, take the identifier at its root, and rewrite it when `scope.getBinding` gives a rune's binding, so that a shadowing parameter or a local of the same name is left alone. Tests in `packages/transform/test/transform.test.ts`: the four positions, `typeof n.a`, a `$derived`, a `$state.raw`, a shadowed name that must not change, and a class field (`typeof this.count` in a method).
3. **Whatever else step 1 finds** is fixed here, each with its own test, or written into `docs/angular-limits.md` if it is a decision.
4. **The React transform** is checked for the same case and needs no change (types are erased after it and checked before it): one test that says so, so that the difference between the two transforms is on record.

*Done when* the type-check test passes on the whole list and runs in `npm test -w @re-runes/angular`. PATCH.

### M66: three small fixes in the runtimes (A-3, SEC-5, section 9)

1. **A-3.** Test first: a rune file with `$inspect(n)` at module level, imported in a development build with a DOM and no injection context, expects an `init` log and an `update` log after a write. Today it throws NG0203. The fix in `packages/angular/src/internal.ts`: outside an injection context `inspect` runs as a root effect (the `createWatch` path that `$effect.root` uses), which is never stopped, as in core and Vue. `docs/angular-derived-and-effect.md` gets a line.
2. **SEC-5.** Test first: restoring a snapshot with an array of 200,000 items in the devtools throws a `RangeError`. The fix in `packages/core/src/devtools.ts:48`: set `length` and assign in a loop, or `splice` in chunks, keeping one notification.
3. **The four Lows.** For each, the matching test of core's `effectRoot` is run against the Vue and the Angular runtime, and must fail first:
   - Vue, development: a cleanup that throws must not keep the later effects running after `stop()`.
   - Angular and Vue: `stop()` from an effect's own cleanup during a rerun must not run the effect once more.
   - Angular and Vue: `stop()` called by an effect while it runs must still run the cleanup that the run returns (`run()` in Angular's `internal.ts` assigns the cleanup after `fn` returns: it has to know that it was stopped meanwhile).
   - Vue: the root's cleanup runs untracked.
   One that turns out to be Vue's or Angular's own behaviour, which this package cannot change without patching, goes to the limits page with the reason, and is closed as declined.

*Done when* the suite, the type check, lint and size pass. Then **0.17.2**: changesets, `changeset version`, build, commit, push, the Publish workflow at the owner's word, the website.

### M67: a failed `load()` on the server (A-2, A-10)

The getters cannot simply show the error on the server. The browser hydrates with the fallback (`dehydrate()` gives nothing after an error), so HTML that shows `error` would not match what the browser renders first. That rule of hydration stays.

1. **The design**, written into `DESIGN.md` ("Decisions from M67") before the code. Proposed:
   - `load({ throw: true })` rejects with what the request threw. `load()` without it is as today, so nothing breaks.
   - The comment of `load()` and `docs/resource.md` stop pointing to `error` for the server, and say what the server shows after a failure (the fallback) and why.
   - Not proposed: carrying the error through `dehydrate()`. An error is not plain data, and the browser asking again after a failed server request is the better default.
   The owner's word is needed on the name of the option, since it is new public API of `resource` (criterion 1 of "Before 1.0").
2. **The code**, test first, in core: a failing fetcher with `load({ throw: true })` rejects with the same error object, on the server and in the browser; a replaced request gives the outcome of the newest one; an idle source resolves with `undefined`. The same test through the `reactivity` entries of React, Vue and Angular, and through `bindResource` and `fetchClient` (an `HttpError` arrives as it is).
3. **Docs:** `docs/resource.md` (server rendering, the table of members), the server pages of the three frameworks, `docs/api.md`, the AI rules pages.

*Done when* a loader can write `try { await todos.load({ throw: true }) } catch { … }` in all three frameworks. MINOR.

### M68: the request guard of Angular by default (A-6, A-7, A-8)

1. **`ng add` adds `provideRunesServer()`.** When the project has a server config (the file that `provideServerRendering` is in, found from the `server` option of the build target, not by a fixed name), the schematic adds the import and the provider. Tests first, as for the builder change: a fresh `ng new --ssr` config, a second run (no second provider), a file with a BOM, a config that it does not recognise (it changes nothing and prints the two lines to add), and an app with no server (nothing happens).
2. **A warning with no guard.** In development, on a server (no `document`), the first compiled rune file of Angular that loads with no server render check set warns once: what is missing and the line to add. It is raised from the module markers, which only the Angular target emits, so React and Vue never see it. To settle in the design: how a Node unit test without a DOM turns it off (proposed: it does not warn under a test runner, and `provideRunesServer()` in the test config silences it as well), and that it holds with two copies of the package (`DESIGN.md`, "Two copies of a package").
3. **Docs:** `docs/angular-server-rendering.md`, `docs/angular-getting-started.md`, `docs/angular-ai-rules.md` (rule 10 no longer says "silent"), `docs/angular-limits.md`.

*Done when* an app made with `ng new --ssr` and `ng add @re-runes/angular` refuses a write to module state during a request with no further step (an example or a fixture app with a real `renderApplication`). MINOR.

### M69: what was left open before 1.0

1. **`$inspect.trace` in Angular.** Today a compile error. Core's graph has the trace for objects; primitives are native signals, which have no such hook. Step one is the design: what can be shown truthfully (the name, and which followed value changed). If it can only be half true, the compile error stays, with the reason in `DESIGN.md` and the limits page, and the item is closed as declined. That outcome is acceptable; a trace that lies is not.
2. **`ReactiveMap.getOrInsert` and `getOrInsertComputed` in core's types**, with a test that the method follows and notifies as `get` and `set` do, on a runtime that has it and on one that does not.
3. **`ReactiveValue` exported** from the `reactivity` entries, with its page in `docs/api.md` and a sample that `docs.test.ts` checks.
4. **Frozen compiled output.** The mechanism now, the freeze at 1.0: a script that writes the compiled output of the fixtures of both compilers to `packages/*/test/frozen/<version>/`, and a test that runs every frozen folder against the current runtime. A first folder is written for 0.18.0, to prove the mechanism; `RELEASING.md` gets the step for 1.0 and every later minor.

*Done when* the three additive items are in, and the frozen test fails when a helper's argument or return value is changed by hand (tried once, and written down). MINOR.

### M70: the size budgets (A-4)

Last, because M67 to M69 add weight to core, react and angular.

1. Measure each package after M69, and what each new export costs an app that does not use it (it must cost nothing: the tree-shaking test of M51 covers it).
2. Look once for weight to take out of the React runtime, with a limit of one session; anything found is its own commit with the suite green.
3. Set the budget of each package for 1.0 on purpose, with about 5% of room, and write the numbers and the reason into `DESIGN.md`. `scripts/size.mjs` prints the room that is left.

*Done when* no package is within 2% of its budget. Then **0.18.0**, released as above, and the website.

## 3. Order, and what depends on what

M65 and M66 touch different packages and can be done in either order; both go out in 0.17.2. M67, M68 and M69 are independent of each other. M70 is last. Each milestone ends with build, tests, type check, lint and size green, and a commit.

Every step is done by Fable in one session, as M64 was, unless the owner names another model.

## 4. Questions for the owner

Only these need a word before their step starts; everything else goes ahead.

1. M67: the name `load({ throw: true })`, or another form (a second method, or a result object).
2. M68: that `ng add` may edit the server config file as well as `angular.json`.
3. The two starts of the Publish workflow (0.17.2 and 0.18.0).

## 5. After it

A short audit of the diff from `f022b35`, with the IDs of the report: each of A-1 to A-10, SEC-5 and the four Lows is marked fixed, declined with its limit, or open, in a "Result" line under its milestone here and in `ROADMAP.md`.

## 6. Result (2026-12-30)

Done in one session by Fable. Build, tests, type check, lint and size were green after each milestone; the suite went from 3,979 tests to 4,097.

| Item | Result | Where |
| :--- | :--- | :--- |
| A-1 (T7) | Fixed. `typeof` of a rune variable is rewritten in every type position; the cause was that Babel's scope lists no reference under a type annotation. | M65, `rewriteTypeQueries` in `packages/transform/src/transform.ts` |
| A-5, A-9 | Done. `compiled-types.test.ts` type-checks every input as written and as compiled, in one TypeScript program; four inputs failed before the fix of A-1. It found nothing else. | M65 |
| A-3 | Fixed. `$inspect` with no injection context is an effect of a root that is never stopped. | M66 |
| SEC-5 | Fixed. `applyState` assigns a long array in a loop. | M66 |
| Section 9 of the plan of 0.13.0 | Fixed, all four, in Vue and in Angular where they applied. In Vue a cleanup is also run once only: Vue calls it again from inside itself when it stops its own root. | M66 |
| A-2, A-10 | Done as `load({ throw: true })`. `error` keeps the fallback on the server, for hydration. | M67 |
| A-6, A-7 | Done. `ng add` adds `provideRunesServer()` to a config that it recognises, and prints the two lines otherwise. | M68 |
| A-8 | Done, in the Angular package and not in core: React sets its check by itself and Vue's compiler writes no module markers. | M68 |
| `ReactiveMap.getOrInsert` | Done: methods of the class, on every engine, and in the types. | M69 |
| `ReactiveValue` | Exported from the `reactivity` entry of every package. | M69 |
| Frozen compiled output | Done: `npm run freeze`, a first folder for 0.18.0, and the step in `RELEASING.md`. A changed helper was tried by hand in each runtime and failed its test. | M69 |
| `$inspect.trace` in Angular | Declined, at the owner's word: it could name objects only, and would be silent for a number or a string. The reason is in `DESIGN.md` and `docs/angular-limits.md`. | M69 |
| A-4 | Done: about 5% of room in each budget, and `npm run size` prints what is left. Nothing was taken out of the React runtime: the weight of that package is its compiler. | M70 |

What differs from the plan:

- M68, "done when": the app of `ng new --ssr` was not generated. The schematic is tested on the files that `ng new --ssr` writes (as text), and the guard itself on a real `renderApplication` (`server.test.ts`); the two were not run together in one generated app.
- M69: the tests of `getOrInsert` and `ReactiveValue` are of additions, so they did not fail first, except the ones of the types.
- The budget of the Angular package was raised twice: to 8,700 B in M68, for the warning, and to 9,100 B in M70.
