import { useState } from 'react';
import { $derived, $state } from '@re-runes/react';

export const computing = { total: 0, label: 0 };

function sum(list: number[]) {
  computing.total++;
  return list.reduce((a, b) => a + b, 0);
}

export function Totals({ factor, title }: { factor: number; title: string }) {
  let items = $state([1, 2, 3]);
  const total = $derived(sum(items) * factor);
  const label = $derived.by(() => {
    computing.label++;
    return `${title}: ${total}`;
  });
  const [ticks, setTicks] = useState(0);

  return (
    <div>
      <p data-testid="label">{label}</p>
      <button onClick={() => items.push(4)}>add</button>
      <button onClick={() => setTicks(ticks + 1)}>tick {ticks}</button>
    </div>
  );
}
