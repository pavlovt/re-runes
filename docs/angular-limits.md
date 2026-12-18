# Angular limits

What `@re-runes/angular` does not do, or does differently from what you might expect. It is version 0.8, together with `@re-runes/vue` the newest of the packages.

## The build

- **Four builders.** `application`, `dev-server`, `karma` and `unit-test` are wrapped. `ng extract-i18n` needs no wrapper: it extracts from templates, and runs as it is. The webpack-based builders of `@angular-devkit/build-angular` are not wrapped; move to `@angular/build` (the output is the same) and run `ng add @re-runes/angular`. The test builders are tried with a full `karma` run of a large app and with the `unit-test` builder on Vitest; watch mode and coverage are not tried.
- **`unit-test` prints a warning** that its `buildTarget` uses `@re-runes/angular:application`, a builder it does not list. It runs, and the files are compiled.
- **A spec sees what a component is after the compiler**, so `readonly` on a rune field is fine in a spec, but a spec that mocks a field as a signal (`{ count: { set: spy } }`) has to follow a field that became `$state`.
- **It patches TypeScript.** The builders patch `ts.sys.readFile` of your app's own `typescript` to run the compiler on what Angular reads, and set `NG_BUILD_PARALLEL_TS=0`, an environment variable that `@angular/build` reads, so that the compilation runs in the patched thread. Compiling in parallel is turned off.
- **`ng add @angular/ssr`** cannot read a project whose builders have other names. Add `@angular/ssr` first, then `ng add @re-runes/angular`.
- **A mistake in a file** fails the build with its message, location and code frame, not as a TypeScript error.
- **Type errors and the debugger show the compiled text.** No source map reaches TypeScript. Edits are inline, so lines mostly match.
- **A monorepo that links `@re-runes/angular`** (a symlink, not an install) needs `"preserveSymlinks": true` in the build options, so that there is one copy of `@angular/core`.

## Not available

- **`$inspect.trace`** is a compile error. `$effect.tracking()` works: it is `true` while a `$derived`, an effect or a template reads it, and `false` in a constructor, an event handler and inside `untrack`.
- **`entryState` and the Redux DevTools bridge** are not available.
- **No ESLint plugin.**

## Behaviour

- **A change to a deep object re-runs every binding that read the object**, not only the ones that read what changed.
- **`$effect` runs in the browser only**, and in a constructor or a field initializer. A write to state that it reads makes it run again, and Angular reports an infinite change detection.
- **A rune cannot be destructured**, and a `$state` that is assigned in its file, or a `$derived`, cannot be exported as a variable. A `const` object from `$state` can be exported.

## Checked

- **A fresh `ng new` app (Angular 22, zoneless)**, with `ng add @re-runes/angular` from the packed package: it maps `application`, `dev-server` and `unit-test`. In it: a rune field as the target of `[(value)]` on a child that has `model()`, a `@defer (on timer)` block that reads runes, `i18n` attributes with `ng extract-i18n` and a build with `localize` (the translation is in the bundle), a signal form around a `signal` model with a `$derived` over its value, and a spec under `ng test` (Vitest) that checks all of it.
- **Apps with `zone.js` and NgModules**: a large app, with components that use runes beside `signal()`.
- **A real `ng add`** on two apps (one zoneless, one with `zone.js`).

## Signal forms

`form()` takes a `WritableSignal`, and a rune field is not one. Keep the model as a `signal({...})` and read the form from runes: `greeting = $derived(this.f.name().value())`. The rest of a signal form works as it does without re-runes.

## Not tried

- Lazy routes, the Angular language service and Nx.
- A very large app: the build time without parallel compilation was 27 s against 21 s on one app and 69 s against 39 s on another.
