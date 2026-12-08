# `$inspect`

`$inspect` is **not supported yet**.

Until it is, an effect that logs a snapshot does the main job: it prints the value when it changes, in the browser.

```tsx file=log.tsx
import { $effect, $state } from 're-runes';

export function Form() {
  const form = $state({ name: '' });

  $effect(() => {
    console.log($state.snapshot(form));
  });

  return <input value={form.name} onChange={(event) => (form.name = event.target.value)} />;
}
```

`$state.snapshot` reads every part of the object, so a change anywhere inside it logs again. A plain `console.log(form)` would print a proxy and run only when `form` itself is replaced.
