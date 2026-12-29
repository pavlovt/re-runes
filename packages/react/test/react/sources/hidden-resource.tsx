import { $state, useFactory } from '@re-runes/react';
import type { Resource } from '@re-runes/react/reactivity';
import { createAsk, createCounted, createHidden, createParts, createStores, hidden, stores, unlinked } from './hidden-resource.rune';

export function List() {
  const { list } = hidden;
  return <p data-testid="list">{list.current ?? (list.loading ? 'loading' : 'none')}</p>;
}

export function Holder() {
  return <p data-testid="n">{hidden.n}</p>;
}

/** Reads the second resource only later, while it follows the instance already. */
export function Later() {
  const store = useFactory(createHidden);
  let open = $state(false);
  return (
    <button data-testid="later" onClick={() => (open = true)}>
      {store.n} {open ? store.late() : 'closed'}
    </button>
  );
}

export function Inside() {
  const store = useFactory(createHidden);
  return <p data-testid="inside">{store.inner.open.current ?? 'loading'}</p>;
}

export function Unfollowed() {
  return (
    <p data-testid="unlinked">
      {unlinked.n} {unlinked.list.current ?? 'loading'}
    </p>
  );
}

export function Parts() {
  const parts = useFactory(createParts);
  return (
    <p data-testid="parts">
      {parts.part.n} {parts.list.current ?? 'loading'}
    </p>
  );
}

export function FirstOfStores() {
  return <p data-testid="first">{stores.first.n}</p>;
}

export function SecondOfStores() {
  return <p data-testid="second">{stores.second.list.current ?? 'loading'}</p>;
}

export function LaterOfStores() {
  const own = useFactory(createStores);
  let open = $state(false);
  return (
    <button data-testid="later" onClick={() => (open = true)}>
      {own.first.n} {open ? own.second.late() : 'closed'}
    </button>
  );
}

export function Doubled() {
  const counted = useFactory(createCounted);
  return <p data-testid="doubled">{counted.double}</p>;
}

function Child({ list }: { list: Resource<string> }) {
  let clicks = $state(0);
  return (
    <button data-testid="child" onClick={() => clicks++}>
      {clicks} {list.current ?? 'loading'}
    </button>
  );
}

export function Passes() {
  const list = useFactory(createAsk);
  return <Child list={list} />;
}
