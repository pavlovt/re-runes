// The components of fixtures/derived.tsx, written with runes.
import { memo, use, useLayoutEffect } from 'react';
import { $derived, $state, getAbortSignal } from '@re-runes/react';
import { useRenderCount } from '../helpers';
import { lists } from './derived-store.rune';
import { cart, counter, setCount } from './store.rune';

export function ModuleList() {
  const list = lists.firstTwo;
  return (
    <p data-testid="module-list" data-frozen={String(Object.isFrozen(list[0]))}>
      {list.map((item) => item.name).join(',')}
    </p>
  );
}

function Size$({ of }: { of: { items: readonly unknown[] } }) {
  return <p data-testid="wrapped">{of.items.length}</p>;
}
const Size = memo(Size$);

/** A local $derived wrapping module state without reading into it. */
export function Wrapped() {
  const wrapped = $derived({ cart });
  return <Size of={wrapped.cart} />;
}

export function RawProxy() {
  const box = $state.raw(cart);
  return <p data-testid="raw-proxy">{box.items.length}</p>;
}

function Item$({ item }: { item: { title: string } }) {
  useRenderCount('Item');
  return <li>{item.title}</li>;
}
export const Item = memo(Item$);

export function OpenTodos({ onRender }: { onRender: (frozen: boolean) => void }) {
  const todos = $state({
    items: [
      { title: 'a', done: false },
      { title: 'b', done: false },
    ],
  });
  const open = $derived(todos.items.filter((item) => !item.done));
  onRender(Object.isFrozen(open[0]));
  return (
    <div>
      <ul>
        {open.map((item, i) => (
          <Item key={i} item={item} />
        ))}
      </ul>
      <button onClick={() => (open[0]!.title = 'A')}>edit</button>
    </div>
  );
}

export function Doubles({ label }: { label: number }) {
  const double = $derived(counter.count * 2 + label);
  const size = $derived(cart.items.length + label);
  return (
    <p>
      {double} {size}
    </p>
  );
}

function SetsCount() {
  useLayoutEffect(() => {
    setCount(5);
  }, []);
  return null;
}

/** Starts depending on `count` in the same commit in which a child writes it. */
export function Late({ show }: { show: boolean }) {
  const value = $derived(show ? counter.count : -1);
  return (
    <div>
      <p data-testid="late">{value}</p>
      {show && <SetsCount />}
    </div>
  );
}

export function DerivedUse({ promise, label }: { promise: Promise<string>; label: string }) {
  const value = $derived(`${label}:${use(promise)}`);
  return <p data-testid="derived-use">{value}</p>;
}

export function DerivedSignal({ factor, onSignal }: { factor: number; onSignal: (s: AbortSignal) => void }) {
  const result = $derived.by(() => {
    onSignal(getAbortSignal());
    return factor * 2 + counter.count;
  });
  return <p data-testid="derived-signal">{result}</p>;
}
