// A factory and components that call it while rendering, in one file.
import { $state } from '@re-runes/react';

export function createCounter() {
  let count = $state(0);
  return {
    get count() {
      return count;
    },
  };
}

export function CallsOwnFactory() {
  const counter = createCounter();
  return <p>{counter.count}</p>;
}

const wrapped = () => createCounter();

export function CallsThroughAHelper() {
  const counter = wrapped();
  return <p>{counter.count}</p>;
}

const label = (n: number) => `n ${n}`;

export function CallsAPlainHelper() {
  return <p>{label(1)}</p>;
}
