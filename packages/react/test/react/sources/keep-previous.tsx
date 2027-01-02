import { useKeepPrevious } from '@re-runes/react';
import { memo, useEffect } from 'react';
import { counts, feeds, few, filled, lists, view } from './keep-previous.rune';

export function List({ id }: { id: string }) {
  const rows = useKeepPrevious(lists.of(id));
  return (
    <b aria-busy={rows.previous} onClick={() => lists.of(id).set(['set'])}>
      {rows.error ? 'failed' : (rows.current?.join() ?? 'loading')}
    </b>
  );
}

const Rows = memo(function Rows({ of }: { of: readonly string[] }) {
  return <i>{of.join()}</i>;
});

/** With an `initial`, and a key that comes from state and may be none. */
export function Filled() {
  const rows = useKeepPrevious(view.id ? filled.of(view.id) : undefined);
  return (
    <b aria-busy={rows?.previous}>
      {rows ? <Rows of={rows.current} /> : 'none'}
    </b>
  );
}

function useList(id: string) {
  return useKeepPrevious(lists.of(id));
}

export function ThroughHook({ id }: { id: string }) {
  const rows = useList(id);
  return <b>{rows.current?.length ?? 'loading'}</b>;
}

export function Feed({ id }: { id: string }) {
  const feed = useKeepPrevious(feeds.of(id));
  return (
    <b aria-busy={feed.previous} onClick={() => feed.more()}>
      {feed.current?.map((page) => page.join()).join('|') ?? 'loading'}
    </b>
  );
}

export function Count({ id }: { id: string }) {
  const count = useKeepPrevious(counts.of(id));
  return <b aria-busy={count.previous}>{count.error ? 'failed' : count.current}</b>;
}

export function Listening({ id, n, log }: { id: string; n: number; log: () => void }) {
  const { refetch } = useKeepPrevious(lists.of(id));
  useEffect(log, [refetch, log]);
  return <b>{n}</b>;
}

export function Small({ id }: { id: string }) {
  const rows = useKeepPrevious(few.of(id));
  return <b aria-busy={rows.previous}>{rows.current?.join() ?? 'loading'}</b>;
}
