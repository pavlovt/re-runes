import { useMemo } from 'react';
import { $derived, $state, useFactory } from '@re-runes/react';
import {
  counter,
  createCounter,
  getCount,
  increment,
  shared,
  todos,
} from './patterns-store.rune';

export function OpenTodos() {
  return (
    <button onClick={() => todos.items.push({ done: false })}>open {todos.open}</button>
  );
}

export function Facade() {
  return (
    <p data-testid="facade">
      {counter.count} {counter.parity}
    </p>
  );
}

export function SharedInstance({ name }: { name: string }) {
  return (
    <button onClick={shared.add}>
      {name} {shared.n}
    </button>
  );
}

export function OwnInstance({ name, step }: { name: string; step: number }) {
  const own = useFactory(() => createCounter(step));
  return (
    <button onClick={own.add}>
      {name} {own.n}
    </button>
  );
}

/** A mistake: the factory has to go through useFactory. */
export function MemoizedInstance() {
  const own = useMemo(() => createCounter(), []);
  return <p>{own.n}</p>;
}

export function DerivedFromFunction() {
  const n = $derived(getCount());
  return <button onClick={increment}>derived {n}</button>;
}

export function useToggle(initial: boolean) {
  let on = $state(initial);
  return {
    get on() {
      return on;
    },
    toggle: () => void (on = !on),
  };
}

export function Toggle() {
  const light = useToggle(false);
  return <button onClick={light.toggle}>light {String(light.on)}</button>;
}

/** Starts from shared state, and is on its own from then on. */
export function Draft() {
  let draft = $state(counter.count);
  return <button onClick={() => draft++}>draft {draft}</button>;
}
