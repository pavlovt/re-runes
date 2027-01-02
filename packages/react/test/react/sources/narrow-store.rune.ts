import { ReactiveMap, ReactiveSet } from '@re-runes/react/reactivity';
// Shared state with several keys, for the tests of which components render again.
import { $derived, $state } from '@re-runes/react';

export const app = $state({
  user: { name: 'ada' } as { name: string } | null,
  theme: 'light',
  items: [] as string[],
  get count(): number {
    return this.items.length;
  },
  rename(name: string) {
    this.user = { name };
  },
});

export class Board {
  title = $state('board');
  cards = $state<string[]>([]);
  cardCount = $derived(this.cards.length);
  plain = 'plain';

  add(card: string) {
    this.cards.push(card);
  }

  get count() {
    return this.cards.length;
  }
}

export const board = new Board();

export const list = $state(['a']);

export function reset() {
  app.user = { name: 'ada' };
  app.theme = 'light';
  app.items = [];
  board.title = 'board';
  board.cards = [];
  list.length = 0;
  list.push('a');
}

// U-5: a part that is asked for by a key that is known when it renders.
export const record = $state<Record<string, number>>({ a: 1, b: 1 });
export const rows = $state<Record<string, { n: number }>>({ a: { n: 1 }, b: { n: 1 } });
export const byKey = new ReactiveMap<string, { n: number }>();
export const chosen = new ReactiveSet<string>();
export const KEY_A = 'a';

export function resetKeyed() {
  for (const key of Object.keys(record)) if (key !== 'a' && key !== 'b') delete record[key];
  record.a = record.b = 1;
  rows.a = { n: 1 };
  rows.b = { n: 1 };
  byKey.clear();
  byKey.set('a', { n: 1 }).set('b', { n: 1 });
  chosen.clear();
}
