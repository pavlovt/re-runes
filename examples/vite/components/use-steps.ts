import { $state } from '@re-runes/react';

export function useSteps() {
  let steps = $state(0);
  return {
    get steps() {
      return steps;
    },
    step: () => void steps++,
  };
}
