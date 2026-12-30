# Notes: executing the plan of the audit of 0.17.1

Goal: every item of `notes/AUDIT-PLAN-2026-12-30.md` (M65 to M70), then 0.17.2 after M66 and 0.18.0 after M70.

Owner's answers (2026-12-30): `load({ throw: true })`; `ng add` may edit the server config; I run `changeset version`, push and update the website, the owner starts Publish; `$inspect.trace` in Angular stays a compile error if it can only be half true.

Done: M65 (`e7581aa`), M66 (`d60d615`), version 0.17.2 (pushed; the owner starts Publish).

Next: M67 (`load({ throw: true })`), M68, M69, M70, then 0.18.0.
