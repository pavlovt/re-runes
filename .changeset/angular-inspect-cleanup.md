---
'@re-runes/angular': patch
---

Angular: `$inspect(a, b).with((type, x: number, y: string) => ...)` now type checks, where it gave TS2345 and failed the build. A `const` local `$state<Foo | null>({ ... })` that is never assigned no longer gives TS2344. The cleanup of an effect in `$effect.root` is no longer followed: a signal that only the cleanup reads does not run the effect again. In `$effect.pre`, `getAbortSignal()` is already aborted when the cleanup runs.
