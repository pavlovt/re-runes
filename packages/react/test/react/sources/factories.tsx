// The components of fixtures/factories.tsx, written with runes.
import { memo, useState } from 'react';
import { $state, useFactory } from '@re-runes/react';
import { useRenderCount } from '../helpers';
import { createCounter, createList, stats } from './factory-store.rune';
import { cart } from './store.rune';

const SizeView = memo(function SizeView({ of }: { of: { readonly size: number } }) {
  return <p data-testid="size-child">{of.size}</p>;
});

export function Stats({ onRead }: { onRead: (size: number) => void }) {
  return (
    <div>
      <p data-testid="size">{stats.size}</p>
      <SizeView of={stats} />
      <button
        onClick={() => {
          cart.items.push({ name: 'x' });
          onRead(stats.size);
        }}
      >
        add
      </button>
    </div>
  );
}

// A function, because React Compiler rejects `api.count += 1` written in the component.
function bump(target: { count: number }) {
  target.count += 1;
}

export function Accessors() {
  let count = $state(1);
  const api = {
    get count() {
      return count;
    },
    set count(next: number) {
      count = next;
    },
  };
  return <button onClick={() => bump(api)}>count {api.count}</button>;
}

export function Factory({ name, onCreate }: { name: string; onCreate: (counter: unknown) => void }) {
  useRenderCount(name);
  const counter = useFactory(createCounter);
  onCreate(counter.increment);
  return (
    <button onClick={() => counter.increment()}>
      {name} {counter.count}
    </button>
  );
}

export function List() {
  const list = useFactory(createList);
  return <button onClick={() => list.push('x')}>list {list.length}</button>;
}

export function InRender() {
  return <p>{createCounter().count}</p>;
}

export function InHandler() {
  const [text, setText] = useState('idle');
  return <button onClick={() => setText(`created ${createCounter().count}`)}>{text}</button>;
}
