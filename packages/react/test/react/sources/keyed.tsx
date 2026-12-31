import { $derived } from '@re-runes/react';
import { useRenderCount, useRenderLog } from '../helpers';
import { calls, lists, shown, things } from './keyed.rune';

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
