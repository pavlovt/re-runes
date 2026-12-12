import { memo } from 'react';
import { useModuleRune, useRuneScope, useStateRune, withRunes } from '../../../src/internal';
import { useRenderCount } from '../helpers';
import { cart, count } from './store';

function CartCount$({ label }: { label?: number }) {
  useRenderCount('CartCount');
  const $$scope = useRuneScope();
  const c = useModuleRune($$scope, cart);
  return (
    <p data-testid="count">
      {c.get().items.length} {label}
    </p>
  );
}
export const CartCount = withRunes(CartCount$);

function Unrelated$() {
  useRenderCount('Unrelated');
  const $$scope = useRuneScope();
  const local = useStateRune($$scope, 0);
  return <button onClick={() => local.set(local.get() + 1)}>{local.get()}</button>;
}
export const Unrelated = withRunes(Unrelated$);

function MemoChild$({ part }: { part: { n: number } }) {
  useRenderCount('MemoChild');
  return <p data-testid="child">{part.n}</p>;
}
export const MemoChild = memo(MemoChild$);

function MemoParent$() {
  const $$scope = useRuneScope();
  const s = useStateRune($$scope, { a: { n: 1 }, b: { n: 1 } });
  return (
    <div>
      <MemoChild part={s.get().a} />
      <p data-testid="b">{s.get().b.n}</p>
      <button onClick={() => s.get().a.n++}>a</button>
      <button onClick={() => s.get().b.n++}>b</button>
    </div>
  );
}
export const MemoParent = withRunes(MemoParent$);

function useCounter$() {
  const $$scope = useRuneScope();
  const n = useModuleRune($$scope, count);
  return { n, inc: () => n.set(n.get() + 1) };
}
export const useCounter = withRunes(useCounter$);

function UsesCounter$() {
  const $$scope = useRuneScope();
  const local = useStateRune($$scope, 0);
  const { n, inc } = useCounter();
  return (
    <div>
      <p data-testid="pair">
        {n.get()} {local.get()}
      </p>
      <button onClick={inc}>shared</button>
      <button onClick={() => local.set(local.get() + 1)}>local</button>
    </div>
  );
}
export const UsesCounter = withRunes(UsesCounter$);
