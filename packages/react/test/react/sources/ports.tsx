import { useRenderLog } from '../helpers';
import { families, familyOf, holder, plainFamily, selectQueries, selectRows, thing } from './ports.rune';
import { styles } from './ports-styles';

export function PlainFamily({ id }: { id: string }) {
  return <p>{plainFamily.of(id).current ?? 'loading'}</p>;
}

export function FamilyInObject({ id }: { id: string }) {
  return <p>{families.user.of(id).current ?? 'loading'}</p>;
}

export function FamilyFromFunction({ id }: { id: string }) {
  return <p>{familyOf().of(id).current ?? 'loading'}</p>;
}

export function Queries() {
  return <p>{selectQueries().join()}</p>;
}

export function RowCount({ again }: { again: number }) {
  return <p data-again={again}>{selectRows().length}</p>;
}

export function Styled() {
  return <p className={styles.text}>{holder.count}</p>;
}

export function Unstyled() {
  return <p>{holder.count}</p>;
}

export function Shown({ log }: { log: string[] }) {
  const text = `${thing.current}${thing.loading ? ' loading' : ''}`;
  useRenderLog('thing', text, log);
  return <p>{text}</p>;
}
