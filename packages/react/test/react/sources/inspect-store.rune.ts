import { $effect, $inspect, $state } from '@re-runes/react';

export const seen: unknown[][] = [];
export const record = (...values: unknown[]) => void seen.push(values);

export class Task {
  done = $state(false);
  constructor(readonly name: string) {}
  toggle() {
    this.done = !this.done;
  }
}

export const list = $state<{ tasks: Task[] }>({ tasks: [] });

let total = $state(0);
export const add = () => total++;

// At module level: right after the write.
$inspect(total).with(record);

export function createGauge() {
  let level = $state(1);
  $inspect('level', level).with(record);
  return {
    fill() {
      level++;
    },
  };
}

export const watchList = () =>
  $effect.root(() => {
    $inspect(list).with(record);
  });
