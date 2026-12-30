# Notes: executing the plan of the audit of 0.17.1

Goal: every item of `notes/AUDIT-PLAN-2026-12-30.md` (M65 to M70), then 0.17.2 after M66 and 0.18.0 after M70.

Owner's answers (2026-12-30): `load({ throw: true })`; `ng add` may edit the server config; I run `changeset version`, push and update the website, the owner starts Publish; `$inspect.trace` in Angular stays a compile error if it can only be half true.

Done: M65, M66, version 0.17.2 (pushed; the owner starts Publish), M67 (`97031a7`), M68.

Next: M69 (inspect.trace in Angular: decide; getOrInsert types; ReactiveValue export; frozen output), M70 (budgets), then 0.18.0.
