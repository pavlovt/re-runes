import { $state, $derived, $effect } from '@re-runes/angular';

export class Todo {
  done = $state(false);
  text = $state.raw('');
  label = $derived(`${this.done ? '[x]' : '[ ]'} ${this.text}`);
  constructor(text: string) {
    this.text = text;
  }
}

export const todos = $state<Todo[]>([new Todo('a'), new Todo('b')]);

export const cart = $state({
  items: [] as { name: string; price: number }[],
  get total(): number {
    return this.items.reduce((s, i) => s + i.price, 0);
  },
});
let added = $state(0);
export function add(item: { name: string; price: number }) {
  cart.items.push(item);
  added++;
}
export const stats = {
  get added() {
    return added;
  },
};
export const dispose = $effect.root(() => {
  $effect(() => {
    (globalThis as any).__cartTotal = cart.total;
  });
});
