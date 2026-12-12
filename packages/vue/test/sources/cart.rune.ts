import { $state, $effect } from '@re-runes/vue';

export interface Item {
  name: string;
  price: number;
}
export const cart = $state({
  items: [] as Item[],
  get total(): number {
    return this.items.reduce((s, i) => s + i.price, 0);
  },
});
let added = $state(0);
export function add(item: Item) {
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
