# @re-runes/core

## 0.6.4

### Patch Changes

- First release as a package of its own. It holds the signal graph, the proxies for `$state`, effects and their owners, the request guard, and the reactive built-ins and devtools that `@re-runes/react` passes on as `./reactivity`, `./reactivity/window` and `./devtools`. It knows no framework. Apps use it through a framework package, not directly.
