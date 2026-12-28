# @re-runes/transform

The compiler of [re-runes](https://github.com/pavlovt/re-runes) for frameworks whose state is a handle with `.value`. It rewrites `$state`, `$derived`, `$effect` and `$inspect` in a file that imports a framework's package into that framework's own reactivity, with a source map.

It is not for apps, and all it exports is internal to re-runes: it can change in any version. Use the package of your framework:

- [`@re-runes/vue`](https://www.npmjs.com/package/@re-runes/vue): Svelte 5 runes for Vue.
- [`@re-runes/angular`](https://www.npmjs.com/package/@re-runes/angular): Svelte 5 runes for Angular.

(`@re-runes/react` has a compiler of its own, for hooks.)

## How the framework packages use it

```ts
import { transform } from '@re-runes/transform';

const result = transform(code, filename, {
  target: {
    package: '@re-runes/angular', // files that import it are changed
    runtime: '@re-runes/angular/internal', // generated code imports its helpers from here
    framework: 'Angular', // for messages
  },
});
// result: { code, map } or null when the file has nothing to transform
```

A target can also name helpers that come from the framework itself (`external: { module: 'vue', names: ['ref', …] }`) and ask for instances with rune fields to be marked raw (`markRaw: true`). The runtime must export `ref`, `shallowRef`, `reactive`, `computed`, `writableDerived`, `effect`, `effectPre`, `effectRoot`, `snapshot` and `inspect`, as `@re-runes/vue/internal` and `@re-runes/angular/internal` do.

A mistake in a file (a destructured rune, `var`, an exported handle) throws a `RuneError` with the line, the column and a code frame.

MIT licensed.
