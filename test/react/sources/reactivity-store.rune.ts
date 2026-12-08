import { $state } from 're-runes';
import { ReactiveMap, ReactiveSet, ReactiveURL } from 're-runes/reactivity';

export class Task {
  done = $state(false);
  constructor(readonly name: string) {}
  toggle() {
    this.done = !this.done;
  }
}

export const selected = new ReactiveSet<string>();
export const tasks = new ReactiveMap<string, Task>();
export const store = $state({ ids: new ReactiveSet<number>() });
export const url = new ReactiveURL('https://example.com/?page=1');

export function reset() {
  selected.clear();
  tasks.clear();
  store.ids.clear();
  url.href = 'https://example.com/?page=1';
}
