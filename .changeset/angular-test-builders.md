---
'@re-runes/angular': minor
---

Builders for tests: `@re-runes/angular:karma` and `@re-runes/angular:unit-test`, which run Angular's own `@angular/build:karma` and `:unit-test` through the same compiler as `application` and `dev-server`. Before, a spec that created a component with `$state` threw "$state ran without being compiled". `ng add` now sets them too. The docs say what to write for a `Signal`-taking API (`computed(() => this.count)`) and for host bindings (`open`, not `open()`).
