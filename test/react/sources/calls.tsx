import { useFactory } from '@re-runes/react';
import { counter, createCounter, getTotal, totals, twice } from './calls-store.rune';

function localTotal() {
  return totals.items.length;
}

export function Total() {
  return <p data-testid="total">{twice(getTotal())}</p>;
}

export function Count() {
  return (
    <button onClick={counter.inc}>
      count {counter.count()}
    </button>
  );
}

export function Own() {
  const c = useFactory(createCounter);
  return <button onClick={() => c.inc()}>own {c.count()}</button>;
}

export function Local() {
  return <p data-testid="local">{localTotal()}</p>;
}
