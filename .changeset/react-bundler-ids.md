---
'@re-runes/react': patch
---

Bundler fixes from the audit of 0.13.0:

- A build no longer fails when a plugin makes a virtual module with a `.ts` or `.js` name and no `\0` in front (for example `virtual:cfg.ts`), or when the Next loader follows a file that is not there. Such a module counts as one with no rune imports. Other read errors, such as too many open files or no right to read, still fail the build.
- The Next setup also runs the loader on `.cjs` and `.cts` files under Turbopack, as it already did under webpack. A config that already has a plain list of loaders for those two is left as it is. The setup no longer throws if the webpack config has no `module`.
