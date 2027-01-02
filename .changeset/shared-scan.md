---
'@re-runes/react': patch
---

The Vite, Rollup and esbuild plugins resolve and read each file once for a whole build when they look for shared state behind imports, and no longer once for each file that leads there. An app with many barrels starts and runs its tests faster.
