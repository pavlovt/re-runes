# Server rendering with Vue

A Vue app rendered on the server and hydrated in the browser works with re-runes. Hydration needs one line, and Nuxt needs a plugin.

## Hydration

Values that come from the browser (`MediaQuery`, the window values, `persisted`) have no value on the server, so they give a fallback there. If the browser took the real value at once, the HTML would not match and Vue would warn. Add the `hydration` plugin to the app, so that these values first give what the server gave, and take the real value after the mount:

```ts file=src/main.ts
import { createSSRApp } from 'vue';
import { hydration } from '@re-runes/vue';
import App from './App.vue';

createSSRApp(App).use(hydration).mount('#app');
```

It is for an app made with `createSSRApp`. A client-side app (`createApp`) does not need it.

A component that hydrates after the mount returns, such as one with an async `setup` under `<Suspense>`, gets the same: what the server gave while it hydrates, then the real value once it has rendered. A read in `setup` after an `await` happens outside the component and is not covered: read the value in the render function, in a `computed` or in the template.

## A store per request

On a server, a module is shared by every request. State in a `.rune.ts` file is shared with it, so if it holds something that depends on the user, one request can see another's.

For state that belongs to one request, make it when the app is set up, with `createContextStore`:

```ts file=src/cart-store.ts
import { $state, createContextStore } from '@re-runes/vue';

class Cart {
  items = $state<string[]>([]);
}

export const [provideCart, useCart] = createContextStore((initial: string[]) => {
  const cart = new Cart();
  cart.items = initial;
  return cart;
});
```

`provideCart(initial)` goes in the `setup` of a component above the ones that use it, usually the root, and `useCart()` in the ones below. Each app instance, so each request, has its own.

## The request guard

Module state is shared by every request, so a write to it while a request renders would show one user what another did. `@re-runes/vue` refuses such a write, as `@re-runes/react` and `@re-runes/angular` do. Nothing to add: the Vite plugin compiles state with a check on every write when Vite builds for the server (`ssr`, which Nuxt and `vite build --ssr` set), and a request is rendering while a component's `setup` or render runs. A build for the browser is not changed, and costs nothing.

A write to state that a module made, from a component that renders, throws "module-level state was changed while rendering on the server". This covers a `let` or an object from `$state`, a class instance with rune fields, a `ReactiveMap` or `ReactiveSet`, a `$derived` over any of them (its sources), and a `resource`. It covers a field, a nested object, an array method, a `Map` or `Set`, a `delete`, a `ref` that was assigned, and the ways to get at an item: `map.get(id)`, `.values()`, `.entries()`, `for...of`, `forEach`, `find`, `filter`, `map` and the like give the item with the check on it, so `store.users.get(id).name = 'x'` is refused too. In Nuxt such a page answers with a 500. State that the request made itself (in `setup`) can be written. Writes outside a component (at start-up, in a route handler) are not refused.

State that a module body makes is module state whenever the body first runs. On the server the plugin marks the body of each file that imports a rune (a `*.rune.ts` file) or something from `@re-runes/vue/reactivity` as module code. So a module that is first loaded while the first request renders (a lazy import, a `require` in `setup`) makes shared state too, and a later render may not write it. The body may write its own state, also after a top-level `await`. The time spent waiting for an `await` is not counted as module code.

Keep state that depends on a user in `createContextStore` anyway: the guard finds a mistake, and the store avoids it.

### What the guard cannot reach

The guard is a check on the objects that re-runes makes. A write that does not pass through them is not seen:

- `toRaw(state)` and `markRaw(...)` give the object that Vue wraps, and a write to it is not checked. The same for a `shallowRef` that is put inside state, and for a `reactive` that is imported from `vue`, not made by a rune: Vue's own objects are not guarded.
- A `v-for` over an array of module state: Vue reads the array without its proxy, so the items reach the template as Vue's own reactive objects, and a child component that gets an item as a prop and writes it is not refused. (A `v-for` over a `Map` or an object is checked.) Copy what a request needs to change.
- A plain `<script>` block of a `.vue` file is not compiled with runes (it is a compile error beside `<script setup>`), and a `.vue` file is not marked as module code: all the state of a `<script setup>` is made by the component, so it belongs to the request.
- A module that makes state only through functions of another file, and imports no rune and nothing from `@re-runes/vue/reactivity`, is not marked. If it is first loaded while a request renders, what it makes is taken for the state of that request. Make the state in a file that imports a rune, or load such a module at start-up.
- State that is made after an `await` inside an async function that the module body calls is not guarded (the waiting time of that function is not module time): make it in the body.

```ts file=src/loaded.rune.ts
import { $state } from '@re-runes/vue';

async function load() {
  await fetch('/config.json');
  const s = $state({ n: 1 }); // made outside the guard: it counts as the state of the request
  return s;
}
export const store = await load(); // shared by every request, and a write in a render is not refused
```

- Vue's own `Set` methods of ES2025 (`union`, `isSubsetOf`, and the rest) do not work on a reactive `Set`, with or without the guard. `Map.prototype.getOrInsert` and `getOrInsertComputed` work, and a write by them is refused when the key is missing.

## Nuxt

The plugin is a Vite plugin, so it goes in the Vite options of Nuxt, and the hydration plugin in a client plugin:

```ts file=nuxt.config.ts
import reRunes from '@re-runes/vue/vite';

export default defineNuxtConfig({
  vite: { plugins: [reRunes()] },
});
```

```ts file=app/plugins/runes.client.ts
import { hydration } from '@re-runes/vue';

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.use(hydration);
});
```

Checked with Nuxt 4: `<script setup>` runes and a `*.rune.ts` file render on the server, `nuxt build` and `nuxt dev` both refuse a write to module state from a page.

## Effects

`$effect` does not run on the server, as `watchEffect` does not run there either. Do what must happen on the server in `setup` or before the render.

## Next

- [Vue limits](vue-limits.md)
