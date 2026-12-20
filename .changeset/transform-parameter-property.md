---
'@re-runes/transform': patch
'@re-runes/vue': patch
'@re-runes/angular': patch
---

A class field that reads a constructor parameter property in `$state` or `$state.raw` is now a compile error, with a code frame. `count = $state(this.svc.start)` with `constructor(private svc: Svc) {}` threw a TypeError when the class was made, because TypeScript sets the parameter property after the fields. To fix it, get the service with `inject()`, or set the field in the constructor: `this.count = $state(this.svc.start)`. A `$derived` and a function that read it are not affected, as they run later.
