# Server rendering with Vue

A Vue app rendered on the server and hydrated in the browser works with re-runes. Two things need setup, and one thing is missing.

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

## What is missing: the request guard

`@re-runes/react` and `@re-runes/angular` refuse a write to shared module state while a request renders. `@re-runes/vue` cannot: Vue's `reactive` has no hook for a write, so state that is shared by requests is not checked. Keep state that depends on a user in `createContextStore`, and keep module state for what is the same for everyone.

## Effects

`$effect` does not run on the server, as `watchEffect` does not run there either. Do what must happen on the server in `setup` or before the render.

## Next

- [Vue limits](vue-limits.md)
