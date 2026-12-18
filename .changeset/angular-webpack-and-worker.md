---
'@re-runes/angular': minor
---

Parallel TypeScript compilation stays on. Angular compiles in a worker thread with a copy of `typescript` of its own, so a worker is now started with a preload that makes the same patch there; the builders no longer set `NG_BUILD_PARALLEL_TS=0`. A development build of Super Productivity takes 19.7 s, against 27 s without parallel compilation. A file with a mistake is reported, in a build that compiles in a worker, as a TypeScript error with the message and the code frame in it.

Builders for the webpack builders of `@angular-devkit/build-angular`, which Angular has deprecated: `@re-runes/angular:browser`, `:webpack-dev-server` and `:webpack-karma`. `ng add` maps `@angular-devkit/build-angular:browser`, `:dev-server` (to the webpack one when the project has a `browser` target) and `:karma`.
