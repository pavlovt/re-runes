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

**Rename:** torioki becomes `getby`, npm package `getby.js` (npm refused `getby`) in step R3a, after the ports and fixes, before publishing.

**Done:** the forks, the clones, the survey, the plan, the start of the three sessions, the `getby.js@0.0.1`
placeholder on npm with its trusted publisher.

**Paused by the owner (2026-12-31).** Nothing resumes until the owner says so. Each fork's `MIGRATION.md` has its
current status. The `getby` install has not finished in any run, so nothing is checked there; let the next run finish
before pausing, or stop the sessions' installs while it runs. The state at the first pause:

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
- **getby** (`D:\work\ai\getby`): torioki 0.31.1 was merged in with its history, the package renamed to `getby.js`
  in import paths, `package.json` and the workflows. A local commit, **not pushed**, and **never installed, built or
  tested**. Next: `pnpm install`, build, typecheck, lint, test, then push. Do not create a GitHub release before that:
  it publishes to npm. The rest of the brand rename stays in step R3a. Library fixes are still made in torioki and
  copied over at R3a.
- Leftover for the owner to delete: `D:\work\ai\getby-old-node_modules`.

**Next step after resuming:** finish getby, wait for the sessions' reports, fix blockers (L), then R2 to R4.

**What did not work:** `D:` is a hard disk and installs and tests are very slow with several running at once; the
owner keeps the work there. The computer crashed once (bugcheck `0x1A`, memory management, 2026-12-30 22:46).
