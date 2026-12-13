// The awkward places for telling whether a component is rendering.
import { memo, use, useLayoutEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useModuleRune, useRuneScope, useStateRune, withRunes } from '../../../src/internal';
import { useSlowRender } from '../helpers';
import { cart, count } from './store';

/** No runes, and re-renders on its own. */
function PlainList$({ renderItem }: { renderItem: (n: number) => ReactNode }) {
  const [n, setN] = useState(0);
  return (
    <div>
      <button onClick={() => setN(n + 1)}>list {n}</button>
      {renderItem(n)}
    </div>
  );
}
export const PlainList = memo(PlainList$);

function Row$({ item, onItem }: { item: { name: string }; onItem: (item: object) => void }) {
  onItem(item);
  return <p data-testid="row">{item.name}</p>;
}
export const Row = memo(Row$);

function RenderPropParent$({ onItem }: { onItem: (item: object) => void }) {
  const $$scope = useRuneScope();
  const c = useModuleRune($$scope, cart);
  return <PlainList renderItem={() => <Row item={c.get().items[0]!} onItem={onItem} />} />;
}
export const RenderPropParent = withRunes(RenderPropParent$);

/** Reads state, then suspends if given a promise. */
function Suspender$({ promise }: { promise?: Promise<unknown> }) {
  const $$scope = useRuneScope();
  const c = useModuleRune($$scope, cart);
  const length = c.get().items.length;
  if (promise) use(promise);
  return <p data-testid="suspender">{length}</p>;
}
export const Suspender = withRunes(Suspender$);

/** Reads state, then throws when told to. */
function Thrower$({ fail }: { fail: boolean }) {
  const $$scope = useRuneScope();
  const c = useModuleRune($$scope, cart);
  const length = c.get().items.length;
  if (fail) throw new Error('boom');
  return <p>{length}</p>;
}
export const Thrower = withRunes(Thrower$);

function Wrap$({ children }: { children: ReactNode }) {
  const $$scope = useRuneScope();
  const c = useModuleRune($$scope, cart);
  return (
    <div>
      {c.get().items.length}
      {children}
    </div>
  );
}
export const Wrap = withRunes(Wrap$);

/** React calls this again during the click, then bails out without committing. */
function Bailout$({ onError }: { onError: (error: unknown) => void }) {
  const $$scope = useRuneScope();
  const [n, setN] = useState(0);
  const items = useStateRune($$scope, [] as string[]);
  return (
    <button
      onClick={() => {
        flushSync(() => {
          setN(1);
          setN(0);
        });
        try {
          items.get().push('x');
        } catch (error) {
          onError(error);
        }
      }}
    >
      {n} {items.get().length}
    </button>
  );
}
export const Bailout = withRunes(Bailout$);

function FlushInHandler$() {
  const $$scope = useRuneScope();
  const n = useStateRune($$scope, 0);
  const items = useStateRune($$scope, [] as string[]);
  return (
    <button
      onClick={() => {
        flushSync(() => n.set(n.get() + 1));
        items.get().push('x');
      }}
    >
      {n.get()} {items.get().length}
    </button>
  );
}
export const FlushInHandler = withRunes(FlushInHandler$);

function Slow$({ name, log, during }: { name: string; log: string[]; during?: () => void }) {
  const $$scope = useRuneScope();
  const c = useModuleRune($$scope, count);
  const value = c.get();
  useSlowRender(name, value, log, during);
  return (
    <span>
      {name}:{value}{' '}
    </span>
  );
}
export const Slow = withRunes(Slow$);

function PlainCleanupChild({ onCleanup }: { onCleanup: (frozen: boolean) => void }) {
  useLayoutEffect(
    () => () => {
      onCleanup(Object.isFrozen(cart.items));
      cart.items.push({ name: 'plain-cleanup' });
    },
    [onCleanup],
  );
  return <p>child</p>;
}

function UnmountLayoutParent$({ onCleanup }: { onCleanup: (frozen: boolean) => void }) {
  const $$scope = useRuneScope();
  const show = useStateRune($$scope, true);
  return (
    <div>
      {show.get() && <PlainCleanupChild onCleanup={onCleanup} />}
      <button onClick={() => flushSync(() => show.set(false))}>hide</button>
    </div>
  );
}
export const UnmountLayoutParent = withRunes(UnmountLayoutParent$);
