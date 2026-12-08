# `$inspect`

`$inspect` is for finding out what your state does while you develop. It logs the values you give it, and logs them again when anything in them changes.

```tsx file=log.tsx
import { $inspect, $state } from '@re-runes/react';

export function Form() {
  const form = $state({ name: '', tags: [] as string[] });

  $inspect(form);

  return <input value={form.name} onChange={(event) => (form.name = event.target.value)} />;
}
```

The console shows `init` and the value when the component mounts, then `update` and the new value after each change. The values are plain copies, as from [`$state.snapshot`](state.md#statesnapshot), so what you see in the console is what was there at that moment.

In production builds it does nothing, and its arguments are not even evaluated. It does nothing on the server either.

## `.with`

`$inspect(...).with(fn)` calls your function instead of `console.log`, with `'init'` or `'update'` followed by the values.

```ts file=cart.rune.ts
import { $inspect, $state } from '@re-runes/react';

export const cart = $state({ items: [] as string[] });

$inspect(cart.items).with((type, items) => {
  if (type === 'update') console.log(items.length, 'items now');
});

// Where was it changed from?
$inspect(cart).with(console.trace);
```

## Where it can be, and when it logs

| Where | When it logs |
| --- | --- |
| In a component or custom hook | after the screen has updated, as [`$effect`](effect.md) does |
| At module level in a rune file | right after each write |
| In a factory, `$effect` or `$effect.root` | as an effect created there would run, and it stops with it |

To find the code that changes a value, put `$inspect(...).with(console.trace)` **in the rune file**: there it runs during the write, so the trace shows who wrote. In a component it runs later, and the trace does not.

A component that inspects state which it does not show renders once more when that state changes, as it would for an `$effect`.

## `$inspect.trace`

As the first statement of a function given to `$effect`, `$effect.pre` or `$derived.by`, `$inspect.trace()` logs why that function runs: "first run", then, in a collapsed group, the name and the current value of each piece of state that changed since the last run.

```tsx file=trace.tsx
import { $effect, $inspect, $state } from '@re-runes/react';

export function Search() {
  let query = $state('');
  $effect(() => {
    $inspect.trace('search');
    document.title = query;
  });
  return <input value={query} onChange={(e) => (query = e.target.value)} />;
}
```

It takes an optional label; without one, it is labelled with the rune or the function's name and its line. Elsewhere in a function it is a compile error. Like `$inspect`, it does nothing in production or on the server.
