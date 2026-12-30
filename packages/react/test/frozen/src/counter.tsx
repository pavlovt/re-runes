import { $derived, $effect, $state } from '@re-runes/react';

function useStep(by: number) {
  let steps = $state(0);
  return {
    get steps() {
      return steps;
    },
    next: () => (steps += by),
  };
}

export function Counter({ log }: { log: number[] }) {
  let n = $state(0);
  const double = $derived(n * 2);
  const step = useStep(2);
  $effect(() => {
    log.push(n);
  });
  return (
    <button
      onClick={() => {
        n++;
        step.next();
      }}
    >
      {n} / {double} / {step.steps}
    </button>
  );
}
