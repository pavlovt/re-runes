---
'@re-runes/angular': patch
'@re-runes/transform': patch
---

Angular: `ng add` can be run a second time, reads an `angular.json` with a byte order mark, and gives the dev server of a project whose `browser` build was migrated before the webpack builder. A `.d.mts` or `.d.cts` file is left as it is, like a `.d.ts`. The mistake of a file that was deleted no longer fails the builds after it. The compiler makes a source map only when one is read.
