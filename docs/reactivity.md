# Reactive `Map`, `Set`, `Date`, `URL` and browser values

`$state` makes plain objects and arrays deeply reactive, but not built-in classes: changing a `Map` held in `$state` shows nothing. `@re-runes/react/reactivity` has versions that do, as `svelte/reactivity` does:

| Class | Version of |
| --- | --- |
| `ReactiveMap` | `Map` |
| `ReactiveSet` | `Set` |
| `ReactiveDate` | `Date` |
| `ReactiveURL` | `URL` |
| `ReactiveURLSearchParams` | `URLSearchParams` |

Each is a subclass of the built-in, so it works wherever the built-in does.

## Shared

Make one in a rune file and import it. Components that show it update when it changes.

```ts file=selection.rune.ts
import { ReactiveSet } from '@re-runes/react/reactivity';

export const selected = new ReactiveSet<string>();
```

```tsx file=row.tsx
import { selected } from './selection.rune';

export function Row({ id }: { id: string }) {
  return (
    <label>
      <input
        type="checkbox"
        checked={selected.has(id)}
        onChange={() => (selected.has(id) ? selected.delete(id) : selected.add(id))}
      />
      {id} ({selected.size} selected)
    </label>
  );
}
```

Outside a component or custom hook they can only be made in a `*.rune` file, like other shared state. Anywhere else it is a compile error, because components importing the file would not update.

## In a component

Wrap it in `$state`, so that it is made once and not on every render. Making one while rendering throws.

```tsx file=picker.tsx
import { $derived, $state } from '@re-runes/react';
import { ReactiveMap } from '@re-runes/react/reactivity';

export function Basket() {
  const amounts = $state(new ReactiveMap<string, number>());
  const total = $derived([...amounts.values()].reduce((sum, n) => sum + n, 0));

  return (
    <button onClick={() => amounts.set('apple', (amounts.get('apple') ?? 0) + 1)}>
      {total} items
    </button>
  );
}
```

## In state and in classes

They can be held in `$state` objects and arrays. In a class with rune fields, declare the field with `$state`: a plain one is a compile error, because it would go unnoticed. A built-in `Map` or `Set` in `$state` gets a warning in development.

```ts file=library.rune.ts
import { $state } from '@re-runes/react';
import { ReactiveDate, ReactiveMap, ReactiveSet } from '@re-runes/react/reactivity';

export const filters = $state({ tags: new ReactiveSet<string>(), since: new ReactiveDate(0) });

export class Library {
  books = $state(new ReactiveMap<string, string>());
}
```

## What is reactive inside

- **What a collection holds is kept as it is**, as in Svelte. A plain object that you `set` or `add` is not made reactive. Instances of classes with runes stay reactive, and a change in one updates what shows the collection.
- Effects and `$derived` values hear of the keys they read: `map.get('a')` does not run again when `'b'` changes. Components render again for any change.
- `ReactiveURL` and its `searchParams` stay in step in both directions.
- The `constructor` of a `ReactiveDate` is `Date`, so a library that copies one, such as a date formatter, gets a plain `Date`.
- [`$state.snapshot`](state.md#statesnapshot) gives a plain `Map`, `Set`, `Date` or `URLSearchParams`, and a string for a URL.

## Keys that are objects

Prefer ids as keys. While rendering, you see snapshots of state objects, not the objects themselves, so `selected.has(todo)` can be `false` for a plain `$state` object that is in the set. Instances of classes with runes work as keys.

## Values from the browser

`MediaQuery` from `@re-runes/react/reactivity`, and the values in `@re-runes/react/reactivity/window`, follow the browser, as in Svelte. Read `.current`: a component that shows it renders again when it changes.

```tsx file=layout.tsx
import { innerWidth, online } from '@re-runes/react/reactivity/window';
import { wide } from './media.rune';

export function Layout() {
  return (
    <p>
      {wide.current ? 'two columns' : 'one column'}, {innerWidth.current ?? '?'} pixels wide
      {online.current === false && ', offline'}
    </p>
  );
}
```

```ts file=media.rune.ts
import { MediaQuery } from '@re-runes/react/reactivity';

export const wide = new MediaQuery('(min-width: 600px)');
```

- `new MediaQuery(query, fallback)` gives `window.matchMedia(query).matches`. Write the whole query, parentheses included. In a component, wrap it in `$state`, like the classes above.
- The window values are `innerWidth`, `innerHeight`, `outerWidth`, `outerHeight`, `scrollX`, `scrollY`, `screenLeft`, `screenTop`, `devicePixelRatio` and `online`.
- They listen to the browser only while something shows or follows them: a component, an `$effect` or a `$derived` that is in use.
- **On the server, and while the page hydrates,** a `MediaQuery` is its `fallback` (`false` if not given) and the window values are `undefined`, so that the HTML matches. The real value follows right after hydration. Without server rendering, it is there from the first render.

## Your own sources: `createSubscriber`

`createSubscriber(start)` lets runes follow anything that tells you when it changes: an event, a WebSocket, another library's store. It returns a function to call where the value is read. `start` runs when the first reader starts listening and gets an `update` function to call on each change. What `start` returns runs after the last reader stops.

```ts file=visibility.rune.ts
import { createSubscriber } from '@re-runes/react/reactivity';

const subscribe = createSubscriber((update) => {
  document.addEventListener('visibilitychange', update);
  return () => document.removeEventListener('visibilitychange', update);
});

export const page = {
  get visible() {
    subscribe();
    return document.visibilityState === 'visible';
  },
};
```

```tsx file=clock.tsx
import { page } from './visibility.rune';

export function Status() {
  return <p>{page.visible ? 'watching' : 'away'}</p>;
}
```

Call `subscribe` where a component can follow it: a getter or a function exported from a rune file, as in [What a component can read](shared-modules.md#what-a-component-can-read), or inside a `$derived` or an `$effect`.
