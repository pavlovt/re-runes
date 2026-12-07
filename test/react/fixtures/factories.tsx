import { memo, useState } from 'react';
import { useFactory } from '../../../src/index';
import {
  accessors,
  useModuleRune,
  useRuneScope,
  useStateRune,
  withRunes,
} from '../../../src/internal';
import { useRenderCount } from '../helpers';
import { createCounter, createList, stats } from './factory-store';
import { cart } from './store';

const SizeView = memo(function SizeView({ of }: { of: { readonly size: number } }) {
  return <p data-testid="size-child">{of.size}</p>;
});

function Stats$({ onRead }: { onRead: (size: number) => void }) {
  const $$scope = useRuneScope();
  const s = useModuleRune($$scope, stats);
  const c = useModuleRune($$scope, cart);
  return (
    <div>
      <p data-testid="size">{s.get().size}</p>
      <SizeView of={s.get()} />
      <button
        onClick={() => {
          c.get().items.push({ name: 'x' });
          onRead(s.get().size);
        }}
      >
        add
      </button>
    </div>
  );
}
export const Stats = withRunes(Stats$);

// A function, because React Compiler rejects `api.count += 1` written in the component.
function bump(target: { count: number }) {
  target.count += 1;
}

function Accessors$() {
  const $$scope = useRuneScope();
  const count = useStateRune($$scope, 1);
  const api = accessors(
    {},
    {
      count: {
        get() {
          return count.get();
        },
        set(next: number) {
          count.set(next);
        },
      },
    },
  ) as { count: number };
  return <button onClick={() => bump(api)}>count {api.count}</button>;
}
export const Accessors = withRunes(Accessors$);

function Factory$({ name, onCreate }: { name: string; onCreate: (counter: unknown) => void }) {
  useRenderCount(name);
  const _createCounter = useModuleRune(useRuneScope(), createCounter);
  const counter = useFactory(_createCounter.get());
  onCreate(counter.increment);
  return (
    <button onClick={() => counter.increment()}>
      {name} {counter.count}
    </button>
  );
}
export const Factory = withRunes(Factory$);

function List$() {
  const _createList = useModuleRune(useRuneScope(), createList);
  const list = useFactory(_createList.get());
  return <button onClick={() => list.push('x')}>list {list.length}</button>;
}
export const List = withRunes(List$);

function InRender$() {
  useRuneScope();
  return <p>{createCounter().count}</p>;
}
export const InRender = withRunes(InRender$);

function InHandler$() {
  useRuneScope();
  const [text, setText] = useState('idle');
  return <button onClick={() => setText(`created ${createCounter().count}`)}>{text}</button>;
}
export const InHandler = withRunes(InHandler$);
