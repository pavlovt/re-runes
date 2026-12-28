# @re-runes/vue

Svelte 5 runes (`$state`, `$derived`, `$effect`) for Vue 3.5.12 and later.

```vue
<script setup lang="ts">
import { $derived, $state } from '@re-runes/vue';

let count = $state(0);
const double = $derived(count * 2);
</script>

<template>
  <button @click="count++">{{ count }} doubled is {{ double }}</button>
</template>
```

Plain variables and plain mutation. A compiler plugin turns runes into Vue's own `ref`, `reactive`, `computed` and `watchEffect`, so `v-model`, props, `watch` and the Vue devtools see them like any other state.

```powershell
npm install @re-runes/vue
```

In `vite.config.ts`, before the Vue plugin:

```ts
import vue from '@vitejs/plugin-vue';
import reRunes from '@re-runes/vue/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [reRunes(), vue()],
});
```

Only files that import from `@re-runes/vue` are changed. Nuxt and webpack are not tried yet.

## Shared state

```ts
// cart.rune.ts
import { $state } from '@re-runes/vue';

export const cart = $state({ items: [] as string[] });
```

```vue
<script setup lang="ts">
import { cart } from './cart.rune';
</script>

<template>
  <button @click="cart.items.push('apple')">{{ cart.items.length }} in cart</button>
</template>
```

No store, no provider. A class can have rune fields as well:

```ts
import { $derived, $state } from '@re-runes/vue';

export class Todo {
  done = $state(false);
  text = $state.raw('');
  label = $derived(`${this.done ? '[x]' : '[ ]'} ${this.text}`);
}
```

## What runs on what

| Rune | Vue |
| --- | --- |
| `let x = $state(v)` | `ref`. In `<script setup>` a `let` is always a ref, so that a template can assign it |
| `const x = $state({…})` | `reactive` |
| `$state.raw(v)` | `shallowRef` |
| `$derived(e)`, `$derived.by(fn)` | `computed`. One that is assigned keeps the assigned value until what it reads changes |
| `$effect(fn)` | `watchEffect` that runs after the DOM changes, with the cleanup `fn` returns |
| `$effect.pre(fn)` | the same, before the DOM changes |
| `$effect.root(fn)` | an effect scope that no component owns. It returns what stops it |
| `$state.snapshot(x)` | a plain copy |
| `$inspect(a, b)` | logs in development, and `.with(fn)` calls `fn` |
| `$inspect.trace()` | in an effect: logs why it ran again, in development |

`untrack`, `batch` and `getAbortSignal` are imported from `@re-runes/vue`. `createContextStore` makes state per provider through `provide` and `inject`.

## Reactive built-ins

`@re-runes/vue/reactivity` has `ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL`, `ReactiveURLSearchParams`, `persisted`, `searchParam`, `resource`, `MediaQuery` and `createSubscriber`. `@re-runes/vue/reactivity/window` has `innerWidth`, `scrollY`, `online` and the other window values. They work as in `@re-runes/react`, with `.current` for values. [`resource`](https://github.com/pavlovt/re-runes/blob/main/docs/resource.md) is server data as state: a fetch that follows state, with `loading`, `error` and a cache.

`ReactiveMap` and `ReactiveSet` are Vue's own reactive collections. The rest are built on `@re-runes/core` and reach Vue through a bridge. A bridged value follows the browser (a listener on a `MediaQuery`) for as long as the component that made it lives, and for ever when it is made at module level.

For an app rendered on the server and hydrated, add the plugin, so that values from the browser first give what the server gave:

```ts
import { createSSRApp } from 'vue';
import { hydration } from '@re-runes/vue';
import App from './App.vue';

createSSRApp(App).use(hydration).mount('#app');
```

## What is different from Svelte, and from `@re-runes/react`

- `$effect` runs in the browser only. On the server a component's effects do not run, as in Vue.
- `$inspect.trace()` works as the first statement of an `$effect` or `$effect.pre` (not in `$derived.by`, where it is an error). `$effect.tracking()` is `true` while an effect, a `$derived`, a `watch` source or a render reads it.
- The request guard is on in a build for the server (Vite's `ssr`, which Nuxt sets): a write to module state while a component renders is refused. Keep state that depends on a user in `createContextStore` anyway.
- Redux DevTools (`@re-runes/vue/devtools`) shows an object or an array made by `$state`, not a class instance. `entryState` is in `@re-runes/vue/reactivity`.
- A `.vue` file is checked by `vue-tsc` from what is in the script, and `let on = $state(true)` is a `boolean` there. A union of literals needs its type written: `$state<'a' | 'b'>('a')`.
- A rune cannot be destructured, and a `$state` that is assigned in its file, or a `$derived`, cannot be exported as a variable. Export an object with getters, or functions.
- There is no ESLint plugin.
- Two `$state` of one object are one state: Vue's `reactive` gives one proxy for one object. In `@re-runes/react` they stay independent, as in Svelte.
- `$effect.pre` runs when Vue's scheduler flushes, so two writes in one tick are one run.
- A class cannot have a public rune field `n` and a private `#n` together: the compiler keeps the public one in `#n`, and says so. Name the private one differently.

## For AI coding assistants

An AI coding assistant does not know re-runes from its training, and habits from Svelte or from the framework are wrong here in places. Put this in your project's `AGENTS.md` or `CLAUDE.md`. The page it points to, [Rules for AI coding assistants](https://github.com/pavlovt/re-runes/blob/main/docs/vue-ai-rules.md), ships inside the package since 0.14.0.

```text
This project uses re-runes (@re-runes/vue): Svelte 5 runes for Vue. It is newer than most AI training data, and Svelte or Vue habits are wrong here in places.
Before writing or changing code that uses $state, $derived or $effect, read node_modules/@re-runes/vue/docs/vue-ai-rules.md (older versions do not have it: read https://pavlovt.github.io/projects/re-runes/docs/vue-ai-rules/ instead).
The rules that matter most:
- Import the runes by name from '@re-runes/vue'. A $state variable has no .value: write count++, not count.value++.
- Give watch() and composables a getter (() => count), not the variable, which passes only the current value. A composable returns a getter too.
- Never destructure a rune or imported state: read cart.items where you use it.
```

## Documentation

- [React, Vue and Angular](https://github.com/pavlovt/re-runes/blob/main/docs/frameworks.md)
- [Getting started with Vue](https://github.com/pavlovt/re-runes/blob/main/docs/vue-getting-started.md)
- [Coming from `ref` and `reactive`](https://github.com/pavlovt/re-runes/blob/main/docs/vue-coming-from-ref-reactive.md)
- [`$derived` and `$effect`](https://github.com/pavlovt/re-runes/blob/main/docs/vue-derived-and-effect.md)
- [Forms and inputs](https://github.com/pavlovt/re-runes/blob/main/docs/vue-forms.md)
- [Recipes](https://github.com/pavlovt/re-runes/blob/main/docs/vue-recipes.md)
- [Server rendering with Vue](https://github.com/pavlovt/re-runes/blob/main/docs/vue-server-rendering.md)
- [Vue limits](https://github.com/pavlovt/re-runes/blob/main/docs/vue-limits.md): read these before relying on it.

MIT licensed.
