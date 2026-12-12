import { $derived, $inspect, $state, useFactory } from '@re-runes/react';
import { createGauge, record, Task } from './inspect-store.rune';

export function Form({ title }: { title: string }) {
  const form = $state({ tags: [] as string[] });
  let count = $state(0);
  let unrelated = $state(0);
  const double = $derived(count * 2);

  $inspect(title, double, form).with(record);

  return (
    <div>
      <button onClick={() => count++}>inc {count}</button>
      <button onClick={() => form.tags.push(`t${form.tags.length}`)}>tag</button>
      <button onClick={() => unrelated++}>other {unrelated}</button>
    </div>
  );
}

export function Plain() {
  let count = $state(0);
  $inspect(count);
  return <button onClick={() => count++}>{count}</button>;
}

export function OneTask() {
  const task = useFactory(() => new Task('write'));
  $inspect(task).with(record);
  return <button onClick={() => task.toggle()}>{String(task.done)}</button>;
}

export function Gauge() {
  const gauge = useFactory(createGauge);
  return <button onClick={() => gauge.fill()}>fill</button>;
}
