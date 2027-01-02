import { useRenderLog } from '../helpers';
import { useLayoutEffect, useState } from 'react';
import { useFactory } from '@re-runes/react';
import {
  configOf,
  selectKept,
  allFamilies,
  beside,
  callable,
  callableTokens,
  countOf,
  createFamilies,
  families,
  familyOf,
  fresh,
  freshOf,
  holder,
  lateFamilies,
  places,
  plainClient,
  plainFamily,
  plainTokens,
  selectQueries,
  selectData,
  selectPlainData,
  selectRows,
  thing,
  toldThing,
} from './ports.rune';
import { mocked, styles, stub } from './ports-styles';
import { useAskedOnce, useClientOf, useMadeFor, useThrown, type Client, type Kept } from './ports-client';

export function PlainFamily({ id }: { id: string }) {
  return <p>{plainFamily.of(id).current ?? 'loading'}</p>;
}

export function FamilyInObject({ id }: { id: string }) {
  return <p>{families.user.of(id).current ?? 'loading'}</p>;
}

export function FamilyFromFunction({ id }: { id: string }) {
  return <p>{familyOf().of(id).current ?? 'loading'}</p>;
}

export function FamilyByKey({ id, type }: { id: string; type: keyof typeof families }) {
  return <p>{families[type].of(id).current ?? 'loading'}</p>;
}

export function FamilyInList({ id }: { id: string }) {
  return <p>{places.deep.list[0]!.of(id).current ?? 'loading'}</p>;
}

export function FamilyInFrozen({ id }: { id: string }) {
  return <p>{`${places.frozen.user.of(id).current ?? 'loading'}, ${places.frozen.list[0]!.of(id).current ?? 'loading'}`}</p>;
}

export function FamilyFromGetter({ id }: { id: string }) {
  return <p>{places.getter.user.of(id).current ?? 'loading'}</p>;
}

export function FamilyBesideMethod({ id }: { id: string }) {
  const { user, count } = beside;
  return <p>{`${user.of(id).current ?? 'loading'} ${count()}`}</p>;
}

export function LateFamily({ id }: { id: string }) {
  return <p>{lateFamilies.user?.of(id).current ?? 'loading'}</p>;
}

export function FamilyInResult({ id }: { id: string }) {
  return <p>{allFamilies().user.of(id).current ?? 'loading'}</p>;
}

export function FamilyInFactory({ id }: { id: string }) {
  const own = useFactory(createFamilies);
  return <p>{own.user.of(id).current ?? 'loading'}</p>;
}

/** Writes through the family of the object in a handler. */
export function FamilyInHandler({ id }: { id: string }) {
  return (
    <button onClick={() => families.user.get(id)?.set('written')}>
      <p>{families.user.of(id).current ?? 'loading'}</p>
    </button>
  );
}

/** Two calls of one function, one of which React Compiler skips when only the other argument changes. */
export function TwoCounts({ a, b }: { a: string; b: string }) {
  const first = countOf(a);
  const second = countOf(b);
  return <p>{`${first} ${second}`}</p>;
}

export function TwoMembers({ a, b }: { a: string; b: string }) {
  const first = fresh.user.of(a).current;
  const second = fresh.user.of(b).current;
  return <p>{`${first} ${second}`}</p>;
}

/** The function that gives the family reads state too. */
export function MemberOfPicked({ id }: { id: string }) {
  return <p>{freshOf().of(id).current ?? 'loading'}</p>;
}

export function Queries() {
  return <p>{selectQueries().join()}</p>;
}

export function RowCount({ again }: { again: number }) {
  return <p data-again={again}>{selectRows().length}</p>;
}

export function DataShown({ again, plain }: { again: number; plain: boolean }) {
  const { rows, user } = plain ? selectPlainData() : selectData();
  return <p data-again={again}>{`${rows.length} ${user?.count ?? 'none'}`}</p>;
}

export function KeptCount({ again }: { again: number }) {
  return <p data-again={again}>{selectKept().length}</p>;
}

export function ConfigUser({ again }: { again: number }) {
  return <p data-again={again}>{configOf().user?.count ?? 'none'}</p>;
}

export function Styled() {
  return <p className={styles.text}>{holder.count}</p>;
}

export function Stubbed() {
  return <p className={String(stub.text)}>{holder.count}</p>;
}

export function Mocked() {
  return <p className={mocked.text}>{holder.count}</p>;
}

export function Unstyled() {
  return <p>{holder.count}</p>;
}

export function ToldShown({ log, onLayout }: { log: string[]; onLayout?: () => void }) {
  const text = `${toldThing.current}${toldThing.loading ? ' loading' : ''}`;
  useRenderLog('thing', text, log);
  useLayoutEffect(() => onLayout?.(), [onLayout]);
  return <p>{text}</p>;
}

export function Shown({ log }: { log: string[] }) {
  const text = `${thing.current}${thing.loading ? ' loading' : ''}`;
  useRenderLog('thing', text, log);
  return <p>{text}</p>;
}

export function CallsClient({ kind, url, times, made }: { kind: 'callable' | 'plain'; url: string; times: number; made: Client[] }) {
  const client = kind === 'callable' ? callable : plainClient;
  return <p>{useClientOf(client, url, times, made)}</p>;
}

type TokenProps = { kind: 'callable' | 'plain'; url: string; made: string[] };

/** A hook that throws a promise that it keeps for its client. */
export function Throws({ kind, url, kept, made }: TokenProps & { kept: Kept }) {
  const client = kind === 'callable' ? callableTokens : plainTokens;
  return <p>{useThrown(client, url, kept, made)}</p>;
}

/** The same where a component gives its client to another one, which throws. */
export function GivesToThrown({ kind, url, kept, made }: TokenProps & { kept: Kept }) {
  const client = kind === 'callable' ? callableTokens : plainTokens;
  return <ThrowsGiven client={client} url={url} kept={kept} made={made} />;
}

function ThrowsGiven({ client, url, kept, made }: { client: Client; url: string; kept: Kept; made: string[] }) {
  'use no memo';
  return <p>{useThrown(client, url, kept, made)}</p>;
}

/** Hooks that make something for their client, in a component that may set state while it renders. */
export function Makes({ kind, url, made, sets }: TokenProps & { sets: boolean }) {
  const client = kind === 'callable' ? callableTokens : plainTokens;
  const [last, setLast] = useState(url);
  if (sets && last !== url) setLast(url);
  return <p>{useMadeFor(client, url, made)}</p>;
}

export function AsksOnce({ kind, url, made, sets }: TokenProps & { sets: boolean }) {
  const client = kind === 'callable' ? callableTokens : plainTokens;
  const [last, setLast] = useState(url);
  if (sets && last !== url) setLast(url);
  return <p>{useAskedOnce(client, url, made)}</p>;
}
