---
'@re-runes/react': patch
'@re-runes/angular': patch
---

- The peer range of `@tanstack/react-query` is `^5.8.2`. 5.1.0 does not exist on npm, and CI tests from 5.8.2.
- `@angular-devkit/architect` is now a dependency of `@re-runes/angular`, so strict installs (pnpm without hoisting, Yarn PnP) find it, and `ng add` saves the package to `dependencies`.
