// The components of fixtures/counter.tsx, written with runes.
import { useEffect, useLayoutEffect } from 'react';
import { $derived, $state } from '@re-runes/react';
import { cart } from './store.rune';

export function Counter() {
  let count = $state(0);
  const double = $derived(count * 2);
  return (
    <button onClick={() => count++}>
      {count} / {double}
    </button>
  );
}

export function Todos({ onRender }: { onRender?: (items: readonly { title: string }[]) => void }) {
  const todos = $state({ items: [{ title: 'a' }] });
  const titles = $derived(todos.items.map((item) => item.title).join(','));
  const items = todos.items;
  onRender?.(items);
  return (
    <div>
      <p data-testid="titles">{titles}</p>
      <ul>
        {items.map((item, i) => (
          <li key={i}>{item.title}</li>
        ))}
      </ul>
      <button onClick={() => todos.items.push({ title: 'b' })}>add</button>
      <button onClick={() => (todos.items[0]!.title = 'A')}>rename</button>
    </div>
  );
}

export function Raw() {
  let box = $state.raw({ n: 1 });
  return (
    <div>
      <p data-testid="raw">{box.n}</p>
      <button onClick={() => (box = { n: box.n + 1 })}>replace</button>
    </div>
  );
}

/** Keeps a value from render and hands it out, as buggy code would. */
export function CaptureBug({ onCapture }: { onCapture: (items: string[]) => void }) {
  const todos = $state({ items: ['a'] });
  const items = todos.items;
  useEffect(() => {
    onCapture(items);
  }, [items, onCapture]);
  return <p>{items.length}</p>;
}

/** Effects mutate state, which is live outside render. */
export function EffectWriter() {
  useLayoutEffect(() => {
    cart.items.push({ name: 'layout' });
  }, []);
  useEffect(() => {
    cart.items.push({ name: 'passive' });
  }, []);
  return <p data-testid="names">{cart.items.map((item) => item.name).join(',')}</p>;
}
