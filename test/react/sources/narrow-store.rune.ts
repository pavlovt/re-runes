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
