import { $state } from '@re-runes/react';
import { ReactiveMap, ReactiveSet, ReactiveURL } from '@re-runes/react/reactivity';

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
export const player = $state({ name: 'a' });
export const scores = new ReactiveMap([[player, 1]]);

export function reset() {
  selected.clear();
  tasks.clear();
  store.ids.clear();
  url.href = 'https://example.com/?page=1';
  player.name = 'a';
}
