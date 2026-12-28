import { $derived, $effect, $state, useFactory } from '@re-runes/react';
import { ReactiveDate, ReactiveMap, ReactiveSet } from '@re-runes/react/reactivity';
import { memo } from 'react';
import { selected, store, Task, tasks, url, scores } from './reactivity-store.rune';

export function Shared({ id }: { id: string }) {
  return (
    <button onClick={() => (selected.has(id) ? selected.delete(id) : selected.add(id))}>
      {id} {selected.has(id) ? 'on' : 'off'} of {selected.size}
    </button>
  );
}

const Row = memo(function Row({ task }: { task: Task }) {
  return (
    <button onClick={() => task.toggle()}>
      {task.name} {task.done ? 'done' : 'open'}
    </button>
  );
});

export function Tasks() {
  return (
    <div>
      <button onClick={() => tasks.set(`t${tasks.size}`, new Task(`t${tasks.size}`))}>add</button>
      {[...tasks.values()].map((task) => (
        <Row key={task.name} task={task} />
      ))}
      <p data-testid="first">{tasks.get('t0')?.done ? 'first done' : 'first open'}</p>
    </div>
  );
}

export function Local() {
  const picked = $state(new ReactiveSet<number>());
  const count = $derived(picked.size);
  return <button onClick={() => picked.add(picked.size)}>local {count}</button>;
}

function Names({ names }: { names: ReactiveMap<number, string> }) {
  return <p data-testid="names">{[...names.values()].join(',')}</p>;
}

export function Owned() {
  const names = useFactory(() => new ReactiveMap<number, string>());
  return (
    <div>
      <button onClick={() => names.set(names.size, `n${names.size}`)}>name</button>
      <Names names={names} />
    </div>
  );
}

export function InState() {
  return <button onClick={() => store.ids.add(store.ids.size)}>ids {store.ids.size}</button>;
}

export function Day() {
  const date = useFactory(() => new ReactiveDate(Date.UTC(2020, 0, 1)));
  return (
    <button onClick={() => date.setUTCDate(date.getUTCDate() + 1)}>
      day {date.getUTCDate()}
    </button>
  );
}

export function Page() {
  return (
    <button
      onClick={() => url.searchParams.set('page', String(Number(url.searchParams.get('page')) + 1))}
    >
      page {url.searchParams.get('page')} at {url.search}
    </button>
  );
}

export function Watcher({ log }: { log: (line: string) => void }) {
  $effect(() => {
    log(`a ${selected.has('a')}`);
  });
  return null;
}

export function Careless() {
  const made = new ReactiveSet<number>();
  return <p>{made.size}</p>;
}

export function Scores() {
  const seen: string[] = [];
  scores.forEach((_, key) => seen.push(key.name));
  return (
    <button
      onClick={() => {
        for (const key of scores.keys()) key.name = 'b';
      }}
    >
      rename {[...scores.keys()].map((key) => key.name).join()} {Array.from(scores, ([key]) => key.name).join()} {seen.join()}
    </button>
  );
}
