# re-runes

<img src="https://raw.githubusercontent.com/pavlovt/re-runes/main/.github/banner-text-left.png" alt="re-runes: State is a variable. $state, $derived and $effect in React" width="100%">

Svelte 5 runes (`$state`, `$derived`, `$effect`) for React and Next.js.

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
- [`ReactiveMap`, `ReactiveSet`, `ReactiveDate`, `ReactiveURL`](docs/reactivity.md) from `@re-runes/react/reactivity`.
- [A store per request](docs/server-components.md#a-store-per-request) with `createContextStore`.
- [An ESLint plugin](docs/eslint.md), `@re-runes/react/eslint`.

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

- [Getting started with Next.js](docs/getting-started-nextjs.md)
- [Getting started with Vite](docs/getting-started-vite.md)
- [What are runes?](docs/what-are-runes.md)
- [All pages](docs/README.md)
- [Known limits](docs/limits.md): read these before relying on it.

## Development

The repository is an npm workspace: `packages/react` is `@re-runes/react`, `packages/vue` is [`@re-runes/vue`](packages/vue/README.md), `packages/angular` is [`@re-runes/angular`](packages/angular/README.md), `packages/transform` is the compiler that those two share, and `packages/core` is `@re-runes/core`, the runtime that both are built on. The commands below run from the root, for all of them.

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

The examples in `examples/next` and `examples/vite` have their own `npm test`, which runs them in a browser. [DESIGN.md](DESIGN.md) explains the decisions, [ROADMAP.md](ROADMAP.md) the plan.

## License

[MIT](LICENSE)
