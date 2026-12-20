---
'@re-runes/react': patch
'@re-runes/vue': patch
---

Packaging: the shared files in `dist` (`chunk-*`) now count as having side effects. They set up the render checks when they load, and a bundler that takes the package as free of side effects dropped them for some imports, for example only `proxy`, `batch` or `untrack`, or a module `$state` read by a plain function. The app then built without the checks that warn about writes during render. Nothing changes in how you write code. For Vue, `index.js` is also listed, because webpack and Rollup skip a file that only re-exports, and the import of the chunk went with it.
