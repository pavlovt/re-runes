// Written by hand in the shape the transform will generate.
import { useEffect, useLayoutEffect } from 'react';
import {
  useDerivedRune,
  useModuleRune,
  useRawRune,
  useRuneScope,
  useStateRune,
  withRunes,
} from '../../../src/internal';
import { cart } from './store';

function Counter$() {
  const $$scope = useRuneScope();
  const count = useStateRune($$scope, 0);
  const double = useDerivedRune($$scope, () => count.get() * 2);
  return (
    <button onClick={() => count.set(count.get() + 1)}>
      {count.get()} / {double.get()}
    </button>
  );
}
export const Counter = withRunes(Counter$);

function Todos$({ onRender }: { onRender?: (items: readonly { title: string }[]) => void }) {
  const $$scope = useRuneScope();
  const todos = useStateRune($$scope, { items: [{ title: 'a' }] });
  const titles = useDerivedRune($$scope, () => todos.get().items.map((item) => item.title).join(','));
  const items = todos.get().items;
  onRender?.(items);
  return (
    <div>
      <p data-testid="titles">{titles.get()}</p>
      <ul>
        {items.map((item, i) => (
          <li key={i}>{item.title}</li>
        ))}
      </ul>
      <button onClick={() => todos.get().items.push({ title: 'b' })}>add</button>
      <button onClick={() => (todos.get().items[0]!.title = 'A')}>rename</button>
    </div>
  );
}
export const Todos = withRunes(Todos$);

function Raw$() {
  const $$scope = useRuneScope();
  const box = useRawRune($$scope, { n: 1 });
  return (
    <div>
      <p data-testid="raw">{box.get().n}</p>
      <button onClick={() => box.set({ n: box.get().n + 1 })}>replace</button>
    </div>
  );
}
export const Raw = withRunes(Raw$);

/** Keeps a value from render and hands it out, as buggy code would. */
function CaptureBug$({ onCapture }: { onCapture: (items: string[]) => void }) {
  const $$scope = useRuneScope();
  const todos = useStateRune($$scope, { items: ['a'] });
  const items = todos.get().items;
  useEffect(() => {
    onCapture(items);
  }, [items, onCapture]);
  return <p>{items.length}</p>;
}
export const CaptureBug = withRunes(CaptureBug$);

/** Effects mutate state, which is live outside render. */
function EffectWriter$() {
  const $$scope = useRuneScope();
  const c = useModuleRune($$scope, cart);
  useLayoutEffect(() => {
    c.get().items.push({ name: 'layout' });
  }, []);
  useEffect(() => {
    c.get().items.push({ name: 'passive' });
  }, []);
  return <p data-testid="names">{c.get().items.map((item) => item.name).join(',')}</p>;
}
export const EffectWriter = withRunes(EffectWriter$);
