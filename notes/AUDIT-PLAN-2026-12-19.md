# Plan: fixing the findings of the audit of 2026-12-19

Written 2026-12-19 against 0.12.0 (commit `4efeec4`). The findings are in [AUDIT-2026-12-19.md](AUDIT-2026-12-19.md). R1 to R9, N1, N2, N4 and N9 were reproduced there, so their tests are known to fail before the fix.

## 1. How the work runs

- One milestone at a time, numbered after the roadmap (M39 onward), with one commit each on `main` and no push.
- **Every fix starts with a test that fails.** The probes of the audit become the tests: the short form with `initial`, `hydrate`, `staleTime` and a reader that returns; the short form in Vue and Angular; two source values that share a key in production; a second user who sees the first one's data.
- **Versions.** RELEASING.md sets the rule here: a change that users notice comes with a changeset, and `changeset version` turns the changesets into one version. So each milestone adds a changeset and does not bump by hand, and M39 to M41 become one release, 0.13.0. This also answers N6 (seven version numbers in one day). It differs from "bump with each change": say so if you want a bump in each commit instead.
- **Approval.** M39, M40 and M41 change public behaviour or API. Each waits for your yes on its plan before any code is written. For M39 and M41 the plan is the output of the Opus planner.
- **Checks after each milestone:** `npm run build`, `npm run typecheck`, `npm test`, from the root and in that order (N1: the tests read `dist`). Do not go on past a failing check.
- **Models and effort.** Opus means the `opus-plan` and `opus-review` agents, Sonnet the `sonnet-work` agent, Haiku the `haiku-work` agent. One agent of each kind for a milestone, never two in parallel. The rule of thumb is the earlier one: **high** for a change to `resource.ts`, `graph.ts`, `proxy.ts` or a build hook, **medium** for tests, docs and CI, **low** for an edit that is given word for word. Opus plans only where a design is still open, and reviews only where behaviour changes. Haiku does only edits that need no judgement.
- **Order.** M39, M40 and M41 all change `packages/core/src/resource.ts`, so they run one after the other. M42 to M46 touch other files and can run in any order after them.

## 2. Milestones

| # | What | Findings | Plan | Work | Review | Version |
| :-- | :--- | :--- | :--- | :--- | :--- | :--- |
| M39 | The short form of `resource` follows nothing | R1, R2 | Opus, high | Sonnet, high | Opus, medium | minor |
| M40 | Keys and the cache: no shared key in production, `clear()`, data of a user | R3, R4, R6 | none | Sonnet, high | Opus, medium | minor |
| M41 | The rest of the `resource` API, before the freeze | R5, R7 to R10 | Opus, high | Sonnet, high | Opus, high | minor |
| M42 | Tests that do not depend on an old build or on load | N1, N9 | none | Sonnet, medium | none | none |
| M43 | Docs and root documents | R11, R12, N4, N8 | none | Sonnet, medium | none | none |
| M44 | Repository files given word for word | N2, carried over | none | Haiku, low | none | none |
| M45 | CI: one matrix for the examples, timeouts, `angular-latest` | N3, A1, C3 | none | Sonnet, medium | none | none |
| M46 | Packaging: core pinned in the adapters; the source map of the Angular hook | N5, T9 | none | Sonnet, low, then Sonnet, high | Opus, medium, for T9 only | patch |

### M39: the short form of `resource` follows nothing

Needs your decision first. The audit gives three choices, and this plan takes the recommended one. If you choose another, the milestone changes.

- Core: with a fetcher alone, run the fetcher outside tracking, so that the effect follows nothing in any framework.
- Development: warn when a fetcher alone reads state, naming the resource, and say "give it as the source".
- Tests first: the four cases of R1 in core, and the short form in Vue and in Angular (R2).
- Docs: [docs/resource.md](../docs/resource.md) line 108 and the samples that rely on the old rule. A changeset that says it breaks, and how to move (the state goes into a source).
- **Plan: Opus, high.** The open question is how development learns that the fetcher read state without changing what follows what. That is a question about `graph.ts`.
- **Work: Sonnet, high.** It changes `resource.ts` and behaviour in React.
- **Review: Opus, medium.** The diff is small.
- **Done when** the R1 and R2 tests pass, the existing 70 resource tests pass unchanged except those that tested the old rule (name each one), and the three checks pass.

### M40: keys and the cache

- R3: a source value with no JSON form is refused in production as in development, or gets a key of its own and is never cached. Pick one in the summary you approve.
- R6: `NaN`, `Infinity` and `undefined` in a source get keys of their own, or are refused.
- R4: a new `clear()`, which drops every answer and the request that is running. A docs section on data that belongs to a user. The orders resource of the three shop examples puts the user's id in the source and calls `clear()` on sign-out.
- Tests first: the two production cases of R3, the two users of R4, and a property test (fast-check, which core already uses): two source values that differ never share a key, with `NODE_ENV=production` too.
- **Work: Sonnet, high.** New public API, `resource.ts`, three examples and their Playwright tests.
- **Review: Opus, medium.**
- **Done when** the new tests pass, the three checks pass, and the Playwright tests of the three shop examples pass locally.

### M41: the rest of the `resource` API

Each of these is a decision, so the planner writes them up with a recommendation and you choose.

- R10: `current` is `T`, not `T | undefined`, when `initial` is given (an overload in core and in the three adapters).
- R5: what an error of `undefined` is.
- R9: what `load()` gives when a later one replaced it.
- R7: one version for `current`, `loading` and `error`, or one each. This is the only one that may reach `proxy.ts`.
- R8: what `loading` means with no reader.
- **Plan: Opus, high.** It is API design, and criterion 3 of "Before 1.0" freezes what comes out.
- **Work: Sonnet, high.**
- **Review: Opus, high.** The last look before the API is listed as stable.
- **Done when** each decision has a test and a line in the docs, the type tests cover both forms with and without `initial`, and the three checks pass.

### M42: tests that do not depend on an old build or on load

- N1: the tests that read `dist` (`packages/core/test/copies-dist.test.ts` and any other, found with a search) fail with "run npm run build" when `dist` is older than the sources or has another version. RELEASING.md gets the build step after `changeset version`.
- N9: `packages/react/test/transform/fixtures.test.ts` loads React Compiler in a `beforeAll`, not inside the first case.
- **Work: Sonnet, medium.** Test code only, no changeset.
- **Done when** `npm test` with a stale `dist` fails with the new message and nothing else, and passes after a build.

### M43: docs and root documents

- R12: a short `resource` section in the root README and in the READMEs of core, React, Vue and Angular, with a link to the docs page.
- R11: the "no `document` means the server" rule in the limits pages.
- N8: the stale line of M38 in the roadmap, and the local path in criterion 2 of "Before 1.0".
- N4: a line in the changelogs on 0.11.4. You need to say first whether it was published.
- The audits and the proposal move under `docs/` or `notes/`, if you want that.
- **Work: Sonnet, medium.** It is writing, so not Haiku. Docs only, no changeset. Run the docs type check that the repository has.

### M44: repository files given word for word

- N2: `.gitattributes` with `* text=auto eol=lf`, then `git add --renormalize .`, and a look at `git status` to see that only line endings changed.
- `SECURITY.md`, with the text given in the task.
- `.github/dependabot.yml` for npm (the root and the eight examples) and for GitHub Actions, weekly.
- **Work: Haiku, low.** Each file is given in full in the task. If the renormalise step shows a content change, it stops and reports.
- Removing `spikes/` (58 files) is not in this milestone: it deletes work, so it waits for your yes.

### M45: CI

- N3: the eight example jobs become one matrix job (name, folder, type-check command), with `timeout-minutes` on every job.
- A1 and C3: an `angular-latest` job beside `vue-latest`, on push and weekly.
- Actions pinned by commit, if you want that (it needs the commit of each tag looked up).
- **Work: Sonnet, medium.** The eight jobs differ in small ways (`tsc`, `vue-tsc` or neither), so it is not a Haiku edit.
- **Done when** the workflow file parses and the matrix lists the same eight folders and commands as before. It cannot be run here: the first push shows the rest.

### M46: packaging

- N5: the adapters depend on `@re-runes/core` and `@re-runes/transform` with an exact version, and `changeset version` is checked to keep them exact. **Sonnet, low.**
- T9: the Angular hook passes the source map on. **Sonnet, high**, then **Opus review, medium**: it is inside the build hook, which is the most fragile part of the repository. Drop it if the hook has no place for a map.
- Patch changesets for both.

## 3. What this plan leaves out

- T7, V4, A2, A3 and A4, which the audit of 2026-12-18 left on purpose.
- A linter and a formatter check for the repository (C6), and lowest-version jobs for Vue and Angular (C3): both are a choice of yours, and neither blocks 1.0.
- Publishing. After M41, `changeset version`, a build, the website and the Publish workflow are yours to start.
