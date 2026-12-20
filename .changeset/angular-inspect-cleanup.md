---
'@re-runes/angular': patch
---

Angular: `$inspect(a, b).with((type, x: number, y: string) => ...)` now type checks, where it gave TS2345 and failed the build. A callback with fewer parameters than values, such as `.with((type) => ...)`, still type checks. A `const` local `$state<Foo | null>({ ... })` that is never assigned no longer gives TS2344. The cleanups of `$effect.root` and of the effects in it are no longer followed: a signal that only a cleanup reads does not run the effect again, and a `computed` that calls `stop()` does not follow what the cleanup reads. In `$effect.pre`, the signal that `getAbortSignal()` gave during the run is aborted before the cleanup runs.
