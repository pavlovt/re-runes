import { $state } from 're-runes';

export function useSteps() {
  let steps = $state(0);
  return {
    get steps() {
      return steps;
    },
    step: () => void steps++,
  };
}
