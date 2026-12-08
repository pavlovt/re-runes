# Getting started with Vite

re-runes is tested with Vite 8 and needs React 19. The plugin needs Node.js 20.19 or later.

## 1. Create an app

Skip this if you have one.

```powershell
npm create vite@latest my-app -- --template react-ts
```

## 2. Install

```powershell
npm install re-runes
```

re-runes is **not released yet**, so this does not work today. Until it does, run `npm pack` in a clone of the repository (after `npm install` and `npm run build`) and install the file it prints:

```powershell
npm install ..\re-runes\re-runes-0.0.0.tgz
```

## 3. Add the plugin

In `vite.config.ts`, with `reRunes()` first, so that it sees your code as you wrote it:

```ts file=vite.config.ts
import react from '@vitejs/plugin-react';
import reRunes from 're-runes/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [reRunes(), react()],
});
```

To use React Compiler too, see [React Compiler](react-compiler.md#vite).

## 4. Write a component with state

Create `src/Counter.tsx`:

```tsx file=src/Counter.tsx
import { $derived, $state } from 're-runes';

export function Counter() {
  let count = $state(0);
  const double = $derived(count * 2);

  return (
    <button onClick={() => count++}>
      Clicked {count} times, doubled {double}
    </button>
  );
}
```

## 5. Share state between components

State outside a component goes in a file whose name ends in `.rune.ts`. Create `src/cart.rune.ts`:

```ts file=src/cart.rune.ts
import { $state } from 're-runes';

export const cart = $state({ items: [] as string[] });

export function addApple() {
  cart.items.push('apple');
}
```

And a component that uses it, `src/Cart.tsx`:

```tsx file=src/Cart.tsx
import { addApple, cart } from './cart.rune';

export function Cart() {
  return <button onClick={addApple}>Items in cart: {cart.items.length}</button>;
}
```

## 6. Show them

Replace `src/App.tsx` with:

```tsx file=src/App.tsx
import { Cart } from './Cart';
import { Counter } from './Counter';

export default function App() {
  return (
    <main>
      <Counter />
      <Cart />
    </main>
  );
}
```

```powershell
npm run dev
```

## Other bundlers

The same plugin is the default export of `re-runes/rollup`, `re-runes/esbuild`, `re-runes/webpack` and `re-runes/rspack`. Add it to `plugins`. These four are tested only by building a small app, not in a browser or in watch mode.

## Next

- [What are runes?](what-are-runes.md)
- [Shared modules](shared-modules.md)
