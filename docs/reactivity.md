# Reactive `Map`, `Set`, `Date` and `URL`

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

They can be held in `$state` objects and arrays. In a class, declare the field with `$state`; a plain field would go unnoticed.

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
