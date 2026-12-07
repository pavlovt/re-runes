# re-runes

Svelte 5 runes (`$state`, `$derived`, `$effect`) for React and Next.js.

```tsx
import { $state } from 're-runes';

export function Counter() {
  let count = $state(0);
  return <button onClick={() => count++}>{count}</button>;
}
```

Status: design stage, not usable yet. See [DESIGN.md](DESIGN.md).
