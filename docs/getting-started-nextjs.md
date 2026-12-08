# Getting started with Next.js

re-runes works with the App Router, with webpack and with Turbopack, in `next dev` and `next build`. It is tested with Next.js 16 and needs React 19.

## 1. Create an app

Skip this if you have one.

```powershell
npx create-next-app@latest my-app
```

The default answers are fine. The files below go in the `app` folder, or in `src/app` if you chose a `src` folder.

## 2. Install

```powershell
npm install re-runes
```

re-runes is **not released yet**, so this does not work today. Until it does, run `npm pack` in a clone of the repository (after `npm install` and `npm run build`) and install the file it prints:

```powershell
npm install ..\re-runes\re-runes-0.0.0.tgz
```

## 3. Add it to the Next.js config

Wrap your config in `withReRunes`. In `next.config.ts`:

```ts file=next.config.ts
import type { NextConfig } from 'next';
import { withReRunes } from 're-runes/next';

const nextConfig: NextConfig = {
  // Keep the options you already have here.
};

export default withReRunes(nextConfig);
```

`withReRunes` takes a config object. If your config is a function, wrap the object it returns.

## 4. Write a component with state

Create `app/counter.tsx`. A component that handles events is a Client Component, so it starts with `'use client'`, as any React component would.

```tsx file=app/counter.tsx
'use client';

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

State outside a component goes in a file whose name ends in `.rune.ts`. Create `app/cart.rune.ts`:

```ts file=app/cart.rune.ts
import { $state } from 're-runes';

export const cart = $state({ items: [] as string[] });

export function addApple() {
  cart.items.push('apple');
}
```

Two components that use it. `app/cart-button.tsx`:

```tsx file=app/cart-button.tsx
'use client';

import { addApple } from './cart.rune';

export function CartButton() {
  return <button onClick={addApple}>Add an apple</button>;
}
```

And `app/cart-total.tsx`:

```tsx file=app/cart-total.tsx
'use client';

import { cart } from './cart.rune';

export function CartTotal() {
  return <p>Items in cart: {cart.items.length}</p>;
}
```

Importing from a `.rune` file is enough: no provider and no hook.

## 6. Put them on a page

Replace `app/page.tsx` with:

```tsx file=app/page.tsx
import { CartButton } from './cart-button';
import { CartTotal } from './cart-total';
import { Counter } from './counter';

export default function Page() {
  return (
    <main>
      <Counter />
      <CartButton />
      <CartTotal />
    </main>
  );
}
```

```powershell
npm run dev
```

Open <http://localhost:3000>. Both buttons work, and the total follows the cart.

## Next

- [What are runes?](what-are-runes.md)
- [Server Components](server-components.md): what runes do on the server, and what you must not do there.
- [React Compiler](react-compiler.md)
