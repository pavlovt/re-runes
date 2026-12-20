---
'@re-runes/transform': minor
'@re-runes/vue': minor
'@re-runes/angular': minor
---

A class field `$state` or `$state.raw` that reads a constructor parameter property is now a compile error, with a code frame. `count = $state(this.svc.start)` with `constructor(private svc: Svc) {}` is refused because whether it works depends on unrelated plain fields and on `useDefineForClassFields`. With `false` and no other field that has a value, it throws a TypeError when the class is made. With `true`, the Angular build fails with TS2729. With `false` and another field that has a value (`title = 'x'`), it happened to work, and now it is refused too. To fix it, use `inject()` (Angular), or set the field in the constructor body: `this.count = $state(this.svc.start)`. A `$derived` and a function that read it are not affected, as they run later.
