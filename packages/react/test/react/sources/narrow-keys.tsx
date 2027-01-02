import { useState } from 'react';
import { byKey, chosen, KEY_A, record, rows } from './narrow-store.rune';

const LOCAL = 'a';

export const ByProp = ({ id }: { id: string }) => <p>{record[id] ?? 'none'}</p>;

export const ByProps = (props: { row: { id: string } }) => <p>{record[props.row.id] ?? 'none'}</p>;

export const ByConstant = () => <p>{record[LOCAL]}</p>;

export const ByImport = () => <p>{record[KEY_A]}</p>;

/** Both, one of them written out. */
export const ByBoth = ({ id }: { id: string }) => <p>{`${record.a} ${record[id]}`}</p>;

export const Deep = ({ id }: { id: string }) => <p>{rows[id]?.n ?? 'none'}</p>;

export function useRecord(key: string) {
  return record[key];
}
export const ByHook = ({ id }: { id: string }) => <p>{useRecord(id) ?? 'none'}</p>;

const useId = (id: string) => useState(id)[0];
export function ByLocal({ id }: { id: string }) {
  const key = useId(id);
  return <p>{record[key]}</p>;
}

/** The key is not known before the return. */
export function AfterReturn({ id }: { id: string | null }) {
  if (!id) return <p>nothing</p>;
  const key = id.trim();
  return <p>{record[key]}</p>;
}

export const InLoop = ({ ids }: { ids: string[] }) => <p>{ids.map((id) => record[id]).join(' ')}</p>;

export const MapGet = ({ id }: { id: string }) => <p>{byKey.get(id)?.n ?? 'none'}</p>;

export const MapWritten = () => <p>{byKey.get('a')?.n ?? 'none'}</p>;

export const MapPart = ({ id }: { id: string }) => <p>{byKey.get(`${id}`)?.n ?? 'none'}</p>;

export const MapHas = ({ id }: { id: string }) => <p>{`${byKey.has(id)}`}</p>;

export const MapSize = ({ id }: { id: string }) => <p>{`${byKey.size} ${byKey.get(id)?.n}`}</p>;

export const MapAll = ({ id }: { id: string }) => <p>{`${[...byKey.values()].length} ${byKey.get(id)?.n}`}</p>;

export const SetHas = ({ id }: { id: string }) => <p>{`${chosen.has(id)}`}</p>;

/** A `props` with nothing in it, which must not be read before the check. */
export function Guarded({ row }: { row?: { id: string } }) {
  return <p>{row ? record[row.id] : 'no row'}</p>;
}

/** The function is called before the line that makes the key. */
export function CalledEarly({ id }: { id: string }) {
  const total = sum();
  const key = useId(id);
  function sum() {
    return record.a;
  }
  return <p>{`${total} ${record[key]}`}</p>;
}

/** `get` by its name as a text, beside a call that is followed by its key. */
export const MapQuoted = ({ id, other }: { id: string; other: string }) => (
  <p>{`${byKey.get(id)?.n} ${byKey['get'](other)?.n}`}</p>
);
