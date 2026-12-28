# re-runes

<img src="https://raw.githubusercontent.com/pavlovt/re-runes/main/.github/banner-text-left.png" alt="re-runes: State is a variable. $state, $derived and $effect in React" width="100%">

Svelte 5 runes (`$state`, `$derived`, `$effect`) for React, Vue and Angular.

Plain variables and plain mutation: no setters, no `.value`, no dependency arrays. A compiler turns runes into the framework's own state, so everything else in the framework keeps working with it.

| Package | For | Install |
|---|---|---|
| [`@re-runes/react`](packages/react/README.md) | React 19, Next.js, Vite | `npm install @re-runes/react` |
| [`@re-runes/vue`](packages/vue/README.md) | Vue 3.5.12 and later, Vite | `npm install @re-runes/vue` |
| [`@re-runes/angular`](packages/angular/README.md) | Angular 22 and later | `ng add @re-runes/angular` |

[`@re-runes/core`](packages/core/README.md) is the runtime they share, and [`@re-runes/transform`](packages/transform/README.md) the compiler that Vue and Angular share. [React, Vue and Angular](docs/frameworks.md) says what is the same and what differs.

## React

```tsx file=counter.tsx
import { $derived, $state } from '@re-runes/react';

export function Counter() {
  let count = $state(0);
  const double = $derived(count * 2);

  return (
    <button onClick={() => count++}>
      {count} doubled is {double}
    </button>
  );
}
```

A compiler plugin turns runes into ordinary React hooks, so it works with React Compiler.

```powershell
npm install @re-runes/react
```

Next.js, in `next.config.ts`:

```ts file=next.config.ts
import { withReRunes } from '@re-runes/react/next';

export default withReRunes({});
```

Vite, in `vite.config.ts`:

```ts file=vite.config.ts
import react from '@vitejs/plugin-react';
import reRunes from '@re-runes/react/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [reRunes(), react()],
});
```

Also: `@re-runes/react/rollup`, `@re-runes/react/esbuild`, `@re-runes/react/webpack`, `@re-runes/react/rspack`. Needs React 19.

## Vue

```vue file=counter.vue
<script setup lang="ts">
import { $derived, $state } from '@re-runes/vue';

let count = $state(0);
const double = $derived(count * 2);
</script>

<template>
  <button @click="count++">{{ count }} doubled is {{ double }}</button>
</template>
```

Runes become `ref`, `reactive`, `computed` and `watchEffect`, so `v-model`, props and the Vue devtools see them as ordinary state.

```powershell
npm install @re-runes/vue
```

In `vite.config.ts`, before the Vue plugin:

```ts file=vue.vite.config.ts
import vue from '@vitejs/plugin-vue';
import reRunes from '@re-runes/vue/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [reRunes(), vue()],
});
```

## Angular

```ts file=counter.ts
import { Component } from '@angular/core';
import { $derived, $state } from '@re-runes/angular';

@Component({
  selector: 'app-counter',
  template: `<button (click)="count = count + 1">{{ count }} doubled is {{ double }}</button>`,
})
export class Counter {
  count = $state(0);
  double = $derived(this.count * 2);
}
```

Runes become `signal`, `computed`, `linkedSignal` and `afterRenderEffect`, so templates, `input()`, `OnPush` and zoneless change detection follow them.

```powershell
ng add @re-runes/angular
```

`ng add` installs the package and changes the `build` and `serve` builders in `angular.json`.

## Shared state

The same in all three: state in a `.rune.ts` file is shared by every component that imports it.

```ts file=cart.rune.ts
import { $state } from '@re-runes/react';

export const cart = $state({ items: [] as string[] });
```

```tsx file=cart-button.tsx
import { cart } from './cart.rune';

export function CartButton() {
  return <button onClick={() => cart.items.push('apple')}>{cart.items.length} in cart</button>;
}
```

No provider, no hook, no selector. Import `$state` from `@re-runes/vue` or `@re-runes/angular` in those frameworks.

## Also

- `$inspect` for logging changes while developing.
- [`resource`](docs/resource.md): server data as state. A fetch that follows state, with `loading` and `error`, a cache, aborting, and server-rendered data that is not fetched again, in all three frameworks.
- [`ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL`](docs/reactivity.md) from `@re-runes/react/reactivity`, and the same in `@re-runes/vue/reactivity` and `@re-runes/angular/reactivity`.
- [A store per request](docs/server-components.md#a-store-per-request) with `createContextStore` in React, and `provideRunesServer()` in Angular for the [request guard](docs/angular-server-rendering.md).
- [An ESLint plugin](docs/eslint.md) for React, `@re-runes/react/eslint`.

## Documentation

- [React, Vue and Angular](docs/frameworks.md)
- [Getting started with Next.js](docs/getting-started-nextjs.md), [with Vite](docs/getting-started-vite.md), [with Vue](docs/vue-getting-started.md), [with Angular](docs/angular-getting-started.md)
- [What are runes?](docs/what-are-runes.md)
- [All pages](docs/README.md)
- Rules for an AI coding assistant, or a person who wants the short list of mistakes: [React](docs/ai-rules.md), [Vue](docs/vue-ai-rules.md), [Angular](docs/angular-ai-rules.md).
- Known limits, read these before relying on it: [React](docs/limits.md), [Vue](docs/vue-limits.md), [Angular](docs/angular-limits.md).

## Development

The repository is an npm workspace: `packages/react` is `@re-runes/react`, `packages/vue` is [`@re-runes/vue`](packages/vue/README.md), `packages/angular` is [`@re-runes/angular`](packages/angular/README.md), `packages/transform` is the compiler that those two share, and `packages/core` is `@re-runes/core`, the runtime that the others are built on. The commands below run from the root, for all of them.

```powershell
npm install
```

```powershell
npm run build
```

```powershell
npm test
```

```powershell
npm run typecheck
```

`npm run lint` checks the sources, and `npm run size` checks the gzipped size of each package against its budget in `scripts/size.mjs` (run it after the build).

The examples in `examples/next` and `examples/vite` have their own `npm test`, which runs them in a browser. [DESIGN.md](DESIGN.md) explains the decisions, [ROADMAP.md](ROADMAP.md) the plan.

## License

[MIT](LICENSE)
