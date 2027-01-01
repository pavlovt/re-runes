# Notes: the migration of three apps

**Goal:** move Umami, Chartbrew and Docmost to re-runes and torioki, to find bugs, what cannot be replaced, and what
is missing. The plan is `notes/PLAN-migrations.md`. The report at the end is `notes/MIGRATION-REPORT.md`.

**Where:** forks under `pavlovt`, cloned in `D:\work\ai\umami`, `D:\work\ai\chartbrew`, `D:\work\ai\docmost`, each
with `upstream` set. Work goes on a branch `re-runes`; `main` stays equal to upstream.

**Decisions of the owner (2026-12-30):**

- Stores and the data layer, in the whole app. TanStack Query, thunks and raw `fetch` become `resource` bound to a
  torioki client. Local `useState` stays.
- Docmost's `ee/` is migrated too, on a local branch `re-runes-ee` that is never pushed (its licence forbids
  distributing it).
- A finding gets a failing test and a line in `notes/MIGRATION-FINDINGS.md`. Only a blocker is fixed in the library at
  once. No release without the owner's word.
- Docker may be used for the backends. Project names `mig-umami`, `mig-chartbrew`, `mig-docmost`; the Hino containers
  that run are not touched.

- A new feature that `POST` invalidation or infinite lists need is built first, without stopping (releases still wait).
- Three sessions, one per app; this repository's session (Sonnet) coordinates and does the library fixes.

**R3a, owner 2027-01-01: carry every later torioki change into getby.** getby holds torioki 0.31.1 as copied at
`35a6786`; torioki has since added `029327e`, the docs and `re-runes` pages commits up to `4547a01`, and the fixes for the
bugs of the ports. Compare the two trees after the rename, do not rely on this list.

**Rename:** torioki becomes `getby`, npm package `getby.js` (npm refused `getby`) in step R3a, after the ports and fixes, before publishing.

**Done:** the forks, the clones, the survey, the plan, the start of the three sessions, the `getby.js@0.0.1`
placeholder on npm with its trusted publisher.

**Resumed 2026-12-31.** `getby` in `C:\work\getby` passes build, type check, lint and 1863 tests and is pushed
(`5d4628b`): only the npm name changed, the stored names and the command stay `torioki` until R3a. The sessions were
told to move to their `C:\work` folders. The state at the first pause, for reference:

**Growing lists (X3):** `pages`, `bindPages`, `keyed` are released in re-runes 0.20.0; torioki's half is committed
(`25b8e07`, not pushed, **not released**; its peer range is now `>=0.20.0`). For the report: a plain `resource` keeps an
answer as fresh when `invalidate()` with no reader comes during `load()` (found in review, not fixed).

**For the report, from the ports (torioki, not fixed):** `refetch()` sends nothing while `staleTime` holds (Umami U-12,
Docmost D-29, seen twice); what `update()` wrote comes undone once `keyed` evicts the key (D-30); `keepPrevious` does
not reach across `keyed` keys (D-32). Tests: `migration-probes` in the Docmost fork.

**From Umami on 0.20.0's build (not verified here, not fixed):** U-21 a `keyed` family inside an exported object, or
returned by a function, stays loading for ever with no request and no error (Vitest only); U-22 an answer dropped while
unread shows in the first render with `loading: false`; U-23 `shared`/`keyed` ignores `vary`, so one share token's answer
shows under another. Smallest inputs: `MIGRATION-FINDINGS.md` in the Umami fork.

**From Chartbrew (not verified here, not fixed):** C-12: `clear()` while `of(key).load({ throw: true })` is in flight
resolves it with `undefined`; if the key is asked for again, the caller from before the sign-out gets the new answer.
Test: `client/test/findings/c12-clear-during-load.test.js` in the Chartbrew fork.

**Fixed on the owner's word (2026-12-31):** C-12 (`load()` cut off by `clear()`), **released in 0.20.1**. U-23 is not fixable in code (a resource knows its call only): documented in torioki `docs/re-runes.md` with a
test. Left for the report: a `load()` still takes the newest answer after a change of source alone, as documented.

**From Docmost's page tree (not verified here, not fixed):** D-39 the older `invalidate()` during `load()` bug above;
D-38 two `load()` calls at once run the fetcher twice; D-37 (torioki) a write made offline rejects instead of waiting,
and writes are not ordered, so Docmost's title and content saves stay on TanStack Query.

**Seen twice (U-21, Docmost D-41):** a `keyed` family held in an object, or returned by a function, is not followed by
the component: it never fetches and shows no error. A silent failure; the first candidate to fix after the report.

**Owner, 2026-12-31, for after the three projects:** first move `D:\work\qa-gard` from torioki to getby (it needs a
real `getby.js` on npm; only the 0.0.1 placeholder is there now), then recommend one of the three apps to test with
qa-gard. In that test, look hardest at how qa-gard **gathers information from the project** and whether it does
it properly; it tests qa-gard and getby at once. After that test: a review of
qa-gard and of getby by a Fable agent (owner).

**Moved to C: (2026-12-31, owner):** testing happens in `C:\work\{umami,chartbrew,docmost,docmost-baseline,getby}`,
copied without `node_modules` and `.next`, so install again. The `D:\work\ai` folders of the three apps are stale: a
running session locks each, so tell each session to move to its `C:\work` folder when it resumes. `getby` and
`docmost-baseline` on D: are junctions to C:. Old copies to delete by hand: `D:\work\ai\getby-on-d`,
`D:\work\ai\docmost-baseline-on-d`, `D:\work\ai\getby-old-node_modules`, `C:\work-ai`, and later the three stale
app folders.

- **The three sessions** were told to stop their agents and containers, commit work in progress locally (no push),
  and write what is half-done and the next step at the top of their fork's `MIGRATION.md`. All three confirmed it:
  Umami `7e1901208` (app ran with seed data, inventory, tests recorded; database in memory, so seed again), Chartbrew
  `9bc9be72` (app never started; run `npm ci` in `server` again), Docmost `ebb783e09` (nine findings, none blocking;
  setup unfinished; nothing checked). No app code is ported yet. Read `MIGRATION.md` first, then send each session a
  message.
- **getby:** no GitHub release before the rename is done, it publishes to npm. Library fixes are made in torioki and
  copied over at R3a.
- Leftover for the owner to delete: `D:\work\ai\getby-old-node_modules`.

**Paused 2027-01-01 on the owner's word.** The re-runes bugs from the ports are fixed and committed (U-22 is fixed since with `isOld`
of `ResourceClient`), 6 commits unpushed, not released (0.21.0 waits for the owner). Umami and Chartbrew are done; Docmost was told to pause its `ee/` move.
**Next step after resuming:** tell Docmost "go"; after it, the report (R2, R3: `notes/MIGRATION-REPORT.md`) with fixed
bugs grouped by severity and app, then R3a getby, R4, qa-gard.

**What did not work:** `D:` is a hard disk and installs and tests are very slow with several running at once; the
owner keeps the work there. The computer crashed once (bugcheck `0x1A`, memory management, 2026-12-30 22:46).
