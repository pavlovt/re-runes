import { $derived, $state } from '@re-runes/react';

export class Cart {
  items = $state<string[]>([]);
  size = $derived(this.items.length);
  add(name: string) {
    this.items.push(name);
  }
}

export const cart = new Cart();

let opened = $state(0);
export const visits = {
  get opened() {
    return opened;
  },
  open: () => opened++,
};
