---
'@re-runes/react': patch
---

Bundler fixes from the audit of 0.13.0:

- A build no longer fails when a plugin makes a virtual module with a `.ts` or `.js` name and no `\0` in front (for example `virtual:cfg.ts`), or when the Next loader follows a file that is not there. Such a module counts as one with no rune imports.
- The Next setup also runs the loader on `.cjs` and `.cts` files under Turbopack, as it already did under webpack, and no longer throws if the webpack config has no `module`.
