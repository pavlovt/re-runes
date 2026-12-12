import { $derived, $effect, $inspect, $state } from '@re-runes/react';

export const seen: number[] = [];

export function Traced() {
  let count = $state(1);
  const cart = $state({ items: [1], note: 'a' });
  const size = $derived.by(() => {
    $inspect.trace('size');
    return cart.items.length;
  });
  $effect(() => {
    $inspect.trace('totals');
    seen.push(count + size);
  });
  return (
    <div>
      <button onClick={() => count++}>count</button>
      <button onClick={() => cart.items.push(2)}>add</button>
    </div>
  );
}
