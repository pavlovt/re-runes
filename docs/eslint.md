# ESLint plugin

The compiler reads one file at a time and knows nothing of types, so some mistakes only show up when the code runs, or not at all. `@re-runes/react/eslint` points at the common ones while you write.

## Setup

It needs ESLint's flat config. In `eslint.config.js`:

```js file=eslint.config.js
import reRunes from '@re-runes/react/eslint';

export default [reRunes.configs.recommended];
```

For TypeScript files, add it after the configuration that parses them, such as the one of `typescript-eslint` or of `eslint-config-next`. The plugin brings no parser.

## Rules

The samples below use this rune file:

```ts file=shop.rune.ts
import { $state } from '@re-runes/react';

export const cart = $state({ prices: [] as number[] });

export function getTotal() {
  return cart.prices.reduce((sum, price) => sum + price, 0);
}

export function createCounter() {
  let count = $state(0);
  return {
    get count() {
      return count;
    },
  };
}
```

### `re-runes/no-factory-in-render` (error)

A factory or class of shared state, called while a component renders, makes new state on every render.

```tsx file=factory.tsx
import { useFactory } from '@re-runes/react';
import { createCounter } from './shop.rune';

export function Counter() {
  const wrong = createCounter(); // reported
  const right = useFactory(createCounter); // fine
  return <p>{wrong.count + right.count}</p>;
}
```

It looks at `new` of anything imported from a rune file, `@re-runes/react/reactivity` or `@re-runes/react/query`, and at calls of imported functions named `create…` or `make…`.

### `re-runes/no-shared-call-in-render` (warning)

A component does not hear of the state that a plain function reads, so what it shows goes stale, with no error.

```tsx file=total.tsx
import { $derived } from '@re-runes/react';
import { getTotal } from './shop.rune';

export function Total() {
  const total = $derived(getTotal()); // fine
  return (
    <p>
      {total} and {getTotal() /* reported */}
    </p>
  );
}
```

It can be wrong about a function that reads no state. Move such a function to a file that is not a rune file.

### `re-runes/no-snapshot-mutation` (warning)

What a component takes out of state while rendering is a read-only snapshot, and writing to it throws.

```tsx file=todos.tsx
import { $state } from '@re-runes/react';

export function Todos() {
  const todos = $state([{ done: false }]);

  return (
    <ul>
      {todos.map((todo, i) => (
        <li key={i}>
          <button onClick={() => (todo.done = true) /* reported */}>wrong</button>
          <button onClick={() => (todos[i]!.done = true) /* fine */}>right</button>
        </li>
      ))}
    </ul>
  );
}
```

It can be wrong about instances of classes with runes, which can be written to. It cannot know what a value is.

## What the rules do not see

They go by names within one file: state passed in as a prop, taken from a barrel file that is not named `*.rune`, or returned by your own hooks is not recognized.
