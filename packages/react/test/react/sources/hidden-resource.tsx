import { $state, useFactory } from '@re-runes/react';
import { createHidden, createParts, hidden, unlinked } from './hidden-resource.rune';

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
