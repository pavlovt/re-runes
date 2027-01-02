import { useKeepPrevious } from '@re-runes/react';
import { useEffect } from 'react';
import { counts, filled, lists, maybe, view } from './zz-rev-b-kp.rune';

export function List({ id }: { id: string }) {
  const rows = useKeepPrevious(lists.of(id));
  return <b aria-busy={rows.previous}>{rows.error ? 'failed' : (rows.current?.join() ?? 'loading')}</b>;
}

export function Count({ id }: { id: string }) {
  const n = useKeepPrevious(counts.of(id));
  return <b aria-busy={n.previous}>{String(n.current)}</b>;
}

export function Maybe({ id }: { id: string }) {
  const n = useKeepPrevious(maybe.of(id));
  return <b aria-busy={n.previous}>{n.loading ? `loading:${n.current}` : `done:${n.current}`}</b>;
}

export function Filled() {
  const rows = useKeepPrevious(view.id ? filled.of(view.id) : undefined);
  return <b aria-busy={rows?.previous}>{rows ? rows.current.join() || 'empty' : 'none'}</b>;
}

export const fired: unknown[] = [];
export function Deps({ id, tick }: { id: string; tick: number }) {
  const rows = useKeepPrevious(lists.of(id));
  const refetch = rows.refetch;
  useEffect(() => {
    fired.push(tick);
  }, [refetch]);
  return <b aria-busy={rows.previous}>{rows.current?.join() ?? 'loading'}</b>;
}
