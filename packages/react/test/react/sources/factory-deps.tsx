import { useFactory } from '@re-runes/react';
import { use, useState } from 'react';
import { Box, load, view } from './factory-deps.rune';

export function Named({ name }: { name: string }) {
  const [other, setOther] = useState(0);
  const box = useFactory(() => new Box(name), [name]);
  return (
    <p>
      <b>{`${box.name} ${box.count} ${other}`}</b>
      <button onClick={() => box.add()}>count</button>
      <button onClick={() => setOther(other + 1)}>other</button>
    </p>
  );
}

/** The address comes from a prop and from state. */
export function Loaded({ path }: { path: string }) {
  const url = `${path}?${view.page}`;
  const answer = useFactory(() => load(url), [url]);
  return <b>{answer.loading ? 'loading' : answer.current}</b>;
}

export function Unstable({ name }: { name: string }) {
  const filter = { name };
  const box = useFactory(() => new Box(filter.name), [filter]);
  return <b>{box.name}</b>;
}

export function Waits({ name, until }: { name: string; until: Promise<void> | null }) {
  const box = useFactory(() => new Box(name), [name]);
  if (until) use(until);
  return <b>{`${box.name} ${box.count}`}</b>;
}
