// The components of fixtures/shared.tsx, written with runes.
import { memo } from 'react';
import { $state } from '@re-runes/react';
import { useRenderCount } from '../helpers';
import { cart, counter } from './store.rune';

export function CartCount({ label }: { label?: number }) {
  useRenderCount('CartCount');
  return (
    <p data-testid="count">
      {cart.items.length} {label}
    </p>
  );
}

export function Unrelated() {
  useRenderCount('Unrelated');
  let local = $state(0);
  return <button onClick={() => local++}>{local}</button>;
}

function MemoChild$({ part }: { part: { n: number } }) {
  useRenderCount('MemoChild');
  return <p data-testid="child">{part.n}</p>;
}
export const MemoChild = memo(MemoChild$);

export function MemoParent() {
  const s = $state({ a: { n: 1 }, b: { n: 1 } });
  return (
    <div>
      <MemoChild part={s.a} />
      <p data-testid="b">{s.b.n}</p>
      <button onClick={() => s.a.n++}>a</button>
      <button onClick={() => s.b.n++}>b</button>
    </div>
  );
}

export function useCounter() {
  return {
    get n() {
      return counter.count;
    },
    inc: () => void counter.count++,
  };
}

export function UsesCounter() {
  let local = $state(0);
  const shared = useCounter();
  return (
    <div>
      <p data-testid="pair">
        {shared.n} {local}
      </p>
      <button onClick={shared.inc}>shared</button>
      <button onClick={() => local++}>local</button>
    </div>
  );
}
