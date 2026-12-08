// A Server Component with runes. It renders once, so state is an ordinary value:
// its own can be changed while rendering, module state cannot.
import { $derived, $state, useFactory } from '@re-runes/react';
import { createSum, tally } from '@/stores/server.rune';

export default function Page() {
  const basket = $state(['apple']);
  const price = $state(10);
  basket.push('pear');
  const total = $derived(price * basket.length);
  const sum = useFactory(() => createSum(1));
  sum.add(2);
  return (
    <main>
      <h1>Server</h1>
      <p data-testid="local">
        {basket.length} items for {total}
      </p>
      <p data-testid="factory">sum {sum.total}</p>
      <p data-testid="module">
        tally {tally.count}, doubled {tally.double}
      </p>
    </main>
  );
}
