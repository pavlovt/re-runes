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

**Done:** the forks, the clones, the survey, the plan, the start of the three sessions.

**Next step:** wait for the sessions' reports; fix blockers (L), then R2 to R4.

**What did not work:** nothing yet.
