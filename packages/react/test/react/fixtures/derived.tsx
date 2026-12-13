import { memo, use, useLayoutEffect } from 'react';
import { computed } from '@re-runes/core';
import { getAbortSignal } from '../../../src/index';
import {
  useDerivedRune,
  useModuleRune,
  useRawRune,
  useRuneScope,
  useStateRune,
  withRunes,
} from '../../../src/internal';
import { useRenderCount } from '../helpers';
import { cart, count } from './store';

/** A module $derived returning a plain array that holds state. */
const firstTwo = computed(() => cart.items.slice(0, 2));

function ModuleList$() {
  const $$scope = useRuneScope();
  const f = useModuleRune($$scope, firstTwo);
  const list = f.get();
  return (
    <p data-testid="module-list" data-frozen={String(Object.isFrozen(list[0]))}>
      {list.map((item) => item.name).join(',')}
    </p>
  );
}
export const ModuleList = withRunes(ModuleList$);

function Size$({ of }: { of: { items: readonly unknown[] } }) {
  return <p data-testid="wrapped">{of.items.length}</p>;
}
const Size = memo(Size$);

/** A local $derived wrapping module state without reading into it. */
function Wrapped$() {
  const $$scope = useRuneScope();
  useModuleRune($$scope, cart);
  const wrapped = useDerivedRune($$scope, () => ({ cart }));
  return <Size of={wrapped.get().cart} />;
}
export const Wrapped = withRunes(Wrapped$);

function RawProxy$() {
  const $$scope = useRuneScope();
  const box = useRawRune($$scope, cart);
  return <p data-testid="raw-proxy">{box.get().items.length}</p>;
}
export const RawProxy = withRunes(RawProxy$);

function Item$({ item }: { item: { title: string } }) {
  useRenderCount('Item');
  return <li>{item.title}</li>;
}
export const Item = memo(Item$);

function OpenTodos$({ onRender }: { onRender: (frozen: boolean) => void }) {
  const $$scope = useRuneScope();
  const todos = useStateRune($$scope, {
    items: [
      { title: 'a', done: false },
      { title: 'b', done: false },
    ],
  });
  const open = useDerivedRune($$scope, () => todos.get().items.filter((item) => !item.done));
  onRender(Object.isFrozen(open.get()[0]));
  return (
    <div>
      <ul>
        {open.get().map((item, i) => (
          <Item key={i} item={item} />
        ))}
      </ul>
      <button onClick={() => (open.get()[0]!.title = 'A')}>edit</button>
    </div>
  );
}
export const OpenTodos = withRunes(OpenTodos$);

function Doubles$({ label }: { label: number }) {
  const $$scope = useRuneScope();
  const c = useModuleRune($$scope, cart);
  const n = useModuleRune($$scope, count);
  const double = useDerivedRune($$scope, () => n.get() * 2 + label);
  const size = useDerivedRune($$scope, () => c.get().items.length + label);
  return (
    <p>
      {double.get()} {size.get()}
    </p>
  );
}
export const Doubles = withRunes(Doubles$);

function SetsCount() {
  useLayoutEffect(() => {
    count.set(5);
  }, []);
  return null;
}

/** Starts depending on `count` in the same commit in which a child writes it. */
function Late$({ show }: { show: boolean }) {
  const $$scope = useRuneScope();
  const value = useDerivedRune($$scope, () => (show ? count.get() : -1));
  return (
    <div>
      <p data-testid="late">{value.get()}</p>
      {show && <SetsCount />}
    </div>
  );
}
export const Late = withRunes(Late$);

function DerivedUse$({ promise, label }: { promise: Promise<string>; label: string }) {
  const $$scope = useRuneScope();
  const value = useDerivedRune($$scope, () => `${label}:${use(promise)}`, [label, promise]);
  return <p data-testid="derived-use">{value.get()}</p>;
}
export const DerivedUse = withRunes(DerivedUse$);

function DerivedSignal$({ factor, onSignal }: { factor: number; onSignal: (s: AbortSignal) => void }) {
  const $$scope = useRuneScope();
  const c = useModuleRune($$scope, count);
  const result = useDerivedRune(
    $$scope,
    () => {
      onSignal(getAbortSignal());
      return factor * 2 + c.get();
    },
    [factor, onSignal],
  );
  return <p data-testid="derived-signal">{result.get()}</p>;
}
export const DerivedSignal = withRunes(DerivedSignal$);
