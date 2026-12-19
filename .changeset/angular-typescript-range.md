---
"@re-runes/angular": patch
---

The `typescript` peer range is `>=5.9 <7`. It was `>=5.9`, with no upper bound, but the build hook depends on the shape of `ts.sys`, and it is tested with TypeScript 5.9 and 6.0 only.
