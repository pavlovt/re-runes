import { useEffect } from 'react';
import { $derived, $state, useFactory } from '@re-runes/react';
import { createCounter } from './counter.rune';

export function useCounter(step: number) {
  let count = $state(0);
  const double = $derived(count * 2);

  useEffect(() => {
    count = 0;
  }, [step]);

  return {
    step,
    increment: () => (count += step),
    get count() {
      return count;
    },
    set count(next: number) {
      count = next;
    },
    nested: {
      get double(): number {
        return double;
      },
    },
  };
}

export const useStarted = (start: number) => useFactory(() => createCounter(start));
