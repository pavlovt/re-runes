# Server rendering with Vue

A Vue app rendered on the server and hydrated in the browser works with re-runes. Three things need setup.

## Hydration

Values that come from the browser (`MediaQuery`, the window values, `persisted`) have no value on the server, so they give a fallback there. If the browser took the real value at once, the HTML would not match and Vue would warn. Add the `hydration` plugin to the app, so that these values first give what the server gave, and take the real value after the mount:

```ts file=src/main.ts
import { createSSRApp } from 'vue';
import { hydration } from '@re-runes/vue';
import App from './App.vue';

createSSRApp(App).use(hydration).mount('#app');
```

It is for an app made with `createSSRApp`. A client-side app (`createApp`) does not need it.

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

Module state is shared by every request, so a write to it while a request renders would show one user what another did. `@re-runes/vue` refuses such a write, as `@re-runes/react` and `@re-runes/angular` do. Two parts:

- **The build for the server.** The Vite plugin compiles state with a check on every write when Vite builds for the server (`ssr`, which Nuxt and `vite build --ssr` set). A build for the browser is not changed, and costs nothing.
- **The app of each request.** Make it with `runesServer`:

```ts file=src/entry-server.ts
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { runesServer } from '@re-runes/vue/server';
import App from './App.vue';

export function render() {
  return renderToString(createSSRApp(App).use(runesServer));
}
```

A write to state that a module made, from a component that renders for that request, throws "module-level state was changed while rendering on the server": a field, a nested object, an array method, a `Map` or `Set`, a `delete`, and a `ref` that was assigned. State that the request made itself (in `setup`) can be written. Writes outside a request (at start-up, in a route handler before the app is made) are not refused.

Keep state that depends on a user in `createContextStore` anyway: the guard finds a mistake, and the store avoids it.

## Effects

`$effect` does not run on the server, as `watchEffect` does not run there either. Do what must happen on the server in `setup` or before the render.

## Next

- [Vue limits](vue-limits.md)
