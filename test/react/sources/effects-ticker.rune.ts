// The factory of fixtures/effects.tsx, written with runes.
import { $effect, $state } from '@re-runes/react';

export function createTicker(log: (line: string) => void) {
  let count = $state(0);
  $effect(() => {
    log(`start ${count}`);
    return () => log('stop');
  });
  return {
    increment: () => count++,
    get count() {
      return count;
    },
  };
}
