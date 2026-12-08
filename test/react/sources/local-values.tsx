// Effects and assigned deriveds that use objects a component makes while rendering.
import { $derived, $effect, $state } from '@re-runes/react';

type Log = (line: string) => void;

export function Limited({ limit, log }: { limit: number; log: Log; tick?: number }) {
  const options = { limit, range: [0, limit] };
  let rows = $state<number[]>([]);

  $effect(() => {
    log(`built ${options.limit}`);
    rows = Object.values(options).flat();
  });

  return <p>{rows.length}</p>;
}

export function Sorted({ items }: { items: string[]; tick?: number }) {
  const sorted = [...items].sort();
  let selected = $derived(sorted[0]);

  return <button onClick={() => (selected = 'z')}>{selected}</button>;
}

export function Open({ log }: { log: Log }) {
  let todos = $state([{ title: 'a', done: false }]);
  let clicks = $state(0);
  const open = todos.filter((todo) => !todo.done);

  $effect(() => {
    log(`open ${open.map((todo) => todo.title).join(' ')}`);
  });

  return (
    <div>
      <button onClick={() => clicks++}>{clicks}</button>
      <button onClick={() => todos.push({ title: 'b', done: false })}>add</button>
      <button onClick={() => (todos[0]!.done = true)}>finish</button>
    </div>
  );
}

export function Defaulted({ tags = [], log }: { tags?: string[]; log: Log; tick?: number }) {
  let count = $state({ tags: -1 });

  $effect(() => {
    log(`counted ${tags.join()}`);
    count = { tags: tags.length };
  });

  return <p>{count.tags}</p>;
}
