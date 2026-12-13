// The components of fixtures/render-mode.tsx, written with runes.
import { memo, use, useLayoutEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { $state } from '@re-runes/react';
import { useSlowRender } from '../helpers';
import { cart, counter } from './store.rune';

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

export function RenderPropParent({ onItem }: { onItem: (item: object) => void }) {
  return <PlainList renderItem={() => <Row item={cart.items[0]!} onItem={onItem} />} />;
}

/** Reads state, then suspends if given a promise. */
export function Suspender({ promise }: { promise?: Promise<unknown> }) {
  const length = cart.items.length;
  if (promise) use(promise);
  return <p data-testid="suspender">{length}</p>;
}

/** Reads state, then throws when told to. */
export function Thrower({ fail }: { fail: boolean }) {
  const length = cart.items.length;
  if (fail) throw new Error('boom');
  return <p>{length}</p>;
}

export function Wrap({ children }: { children: ReactNode }) {
  return (
    <div>
      {cart.items.length}
      {children}
    </div>
  );
}

/** React calls this again during the click, then bails out without committing. */
export function Bailout({ onError }: { onError: (error: unknown) => void }) {
  const [n, setN] = useState(0);
  const items = $state([] as string[]);
  return (
    <button
      onClick={() => {
        flushSync(() => {
          setN(1);
          setN(0);
        });
        try {
          items.push('x');
        } catch (error) {
          onError(error);
        }
      }}
    >
      {n} {items.length}
    </button>
  );
}

export function FlushInHandler() {
  let n = $state(0);
  const items = $state([] as string[]);
  return (
    <button
      onClick={() => {
        flushSync(() => n++);
        items.push('x');
      }}
    >
      {n} {items.length}
    </button>
  );
}

export function Slow({ name, log, during }: { name: string; log: string[]; during?: () => void }) {
  const value = counter.count;
  useSlowRender(name, value, log, during);
  return (
    <span>
      {name}:{value}{' '}
    </span>
  );
}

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

export function UnmountLayoutParent({ onCleanup }: { onCleanup: (frozen: boolean) => void }) {
  let show = $state(true);
  return (
    <div>
      {show && <PlainCleanupChild onCleanup={onCleanup} />}
      <button onClick={() => flushSync(() => (show = false))}>hide</button>
    </div>
  );
}
