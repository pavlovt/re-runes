import { useState } from 'react';
import { $derived } from '@re-runes/react';
import { useRenderCount, useRenderLog } from '../helpers';
import { calls, lists, openings, shown, things } from './keyed.rune';

/** Reads the member of the id that it is given. */
export function Thing({ id }: { id: string }) {
  useRenderCount(`thing ${id}`);
  const thing = things.of(id);
  return <p data-id={id}>{thing.current ?? (thing.loading ? 'loading' : 'nothing')}</p>;
}

/** A hook that takes the id, as one over a query cache does. */
export function useThing(id: string) {
  const thing = things.of(id);
  return { value: thing.current, loading: thing.loading };
}

export function Hooked({ id, log }: { id: string; log: string[] }) {
  const { value, loading } = useThing(id);
  const text = `${value ?? '-'} ${loading}`;
  useRenderLog(id, text, log);
  return <p>{text}</p>;
}

/** The key is an object that every render makes anew, and the read is in a `$derived`. */
export function Called({ page }: { page: number }) {
  const text = $derived(calls.of({ page, url: '/a' }).current ?? 'loading');
  return <p>{text}</p>;
}

/** Off and on, by state: `of` is no hook. */
export function Maybe({ id }: { id: string }) {
  const thing = shown.on ? things.of(id) : undefined;
  return <p>{thing ? (thing.current ?? 'loading') : 'off'}</p>;
}

export function List({ id }: { id: string }) {
  const list = lists.of(id);
  return (
    <>
      <p>{list.current?.join(' ') ?? 'loading'}</p>
      <button disabled={!list.hasMore} onClick={() => void list.more()}>
        {list.loadingMore ? 'loading more' : 'more'}
      </button>
    </>
  );
}

/** A list of the family that keeps none that is closed. */
export function Opened({ id }: { id: string }) {
  const list = openings.of(id);
  return (
    <p data-id={id} onClick={() => void list.more()}>
      {list.current?.join(' ') ?? 'loading'}
    </p>
  );
}

/** Sets state while it renders, as is done for a prop that changed: React renders it again at once. */
export function Stepped({ id }: { id: string }) {
  const [last, setLast] = useState(id);
  if (last !== id) setLast(id);
  const thing = things.of(id);
  return <p>{thing.current ?? 'loading'}</p>;
}

/** The method on its own. */
export function Taken({ id }: { id: string }) {
  const { of } = things;
  const thing = of(id);
  return <p>{thing.current ?? 'loading'}</p>;
}
