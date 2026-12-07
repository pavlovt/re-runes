import { $derived } from 're-runes';
import { cart } from './store.rune';

const firstTwo = $derived(cart.items.slice(0, 2));

export const lists = {
  get firstTwo() {
    return firstTwo;
  },
};
