# re-runes

<img src="https://raw.githubusercontent.com/pavlovt/re-runes/main/.github/banner-text-left.png" alt="re-runes: State is a variable. $state, $derived and $effect in React" width="100%">

Svelte 5 runes (`$state`, `$derived`, `$effect`) for React, Vue and Angular. For Vue see [`@re-runes/vue`](https://www.npmjs.com/package/@re-runes/vue), and for Angular [`@re-runes/angular`](https://www.npmjs.com/package/@re-runes/angular).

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

Plain variables, plain mutation, no setters and no dependency arrays. A compiler plugin turns runes into ordinary React hooks, so it works with React Compiler.

```powershell
npm install @re-runes/react
```

## Shared state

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

No provider, no hook, no selector.

## Also

- `$inspect` for logging changes while developing.
- [`ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL`](https://github.com/pavlovt/re-runes/blob/main/docs/reactivity.md) from `@re-runes/react/reactivity`.
- [A store per request](https://github.com/pavlovt/re-runes/blob/main/docs/server-components.md#a-store-per-request) with `createContextStore`.
- [An ESLint plugin](https://github.com/pavlovt/re-runes/blob/main/docs/eslint.md), `@re-runes/react/eslint`.

## Install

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

Also: `@re-runes/react/rollup`, `@re-runes/react/esbuild`, `@re-runes/react/webpack`, `@re-runes/react/rspack`.

Needs React 19.

## Documentation

- [Getting started with Next.js](https://github.com/pavlovt/re-runes/blob/main/docs/getting-started-nextjs.md)
- [Getting started with Vite](https://github.com/pavlovt/re-runes/blob/main/docs/getting-started-vite.md)
- [What are runes?](https://github.com/pavlovt/re-runes/blob/main/docs/what-are-runes.md)
- [All pages](https://github.com/pavlovt/re-runes/blob/main/docs/README.md)
- [Known limits](https://github.com/pavlovt/re-runes/blob/main/docs/limits.md): read these before relying on it.

## Development

The source, the examples, [DESIGN.md](https://github.com/pavlovt/re-runes/blob/main/DESIGN.md) and [ROADMAP.md](https://github.com/pavlovt/re-runes/blob/main/ROADMAP.md) are in the [repository](https://github.com/pavlovt/re-runes).

## License

[MIT](https://github.com/pavlovt/re-runes/blob/main/LICENSE)
