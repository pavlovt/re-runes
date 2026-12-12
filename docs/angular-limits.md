# Angular limits

What `@re-runes/angular` does not do, or does differently from what you might expect. It is version 0.7, together with `@re-runes/vue` the newest of the packages.

## The build

- **Two builders only.** `application` and `dev-server` are wrapped. `ng test`, `ng extract-i18n` and the webpack-based builders are not tried, and would need a wrapper each.
- **It patches TypeScript.** The builders patch `ts.sys.readFile` of your app's own `typescript` to run the compiler on what Angular reads, and set `NG_BUILD_PARALLEL_TS=0`, an environment variable that `@angular/build` reads, so that the compilation runs in the patched thread. Compiling in parallel is turned off.
- **`ng add @angular/ssr`** cannot read a project whose builders have other names. Add `@angular/ssr` first, then `ng add @re-runes/angular`.
- **A mistake in a file** fails the build with its message, location and code frame, not as a TypeScript error.
- **Type errors and the debugger show the compiled text.** No source map reaches TypeScript. Edits are inline, so lines mostly match.
- **A monorepo that links `@re-runes/angular`** (a symlink, not an install) needs `"preserveSymlinks": true` in the build options, so that there is one copy of `@angular/core`.

## Not available

- **`$effect.tracking` and `$inspect.trace`** are compile errors.
- **`entryState` and the Redux DevTools bridge** are not available.
- **No ESLint plugin.**

## Behaviour

- **A change to a deep object re-runs every binding that read the object**, not only the ones that read what changed.
- **`$effect` runs in the browser only**, and in a constructor or a field initializer. A write to state that it reads makes it run again, and Angular reports an infinite change detection.
- **A rune cannot be destructured**, and a `$state` that is assigned in its file, or a `$derived`, cannot be exported as a variable. A `const` object from `$state` can be exported.

## Not tried

- Apps with `zone.js`.
- `model()`, signal forms, `@defer`, lazy routes, NgModules and i18n.
- The Angular language service and Nx.
- A real `ng add` run (the schematic is tested as a function), and a very large app: the speed without parallel compilation is not measured.
- The conformance samples from Svelte's rune tests have not been ported.
