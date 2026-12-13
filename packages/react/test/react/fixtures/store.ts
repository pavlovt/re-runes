// What the transform will generate for module-level state.
import { proxy, state } from '@re-runes/core';

export const cart = proxy({ items: [] as { name: string }[] });
export const count = state(0);
export const extra = state(0);
export const profile = proxy({ name: 'abc' });

export function reset(): void {
  cart.items.length = 0;
  count.set(0);
  extra.set(0);
  profile.name = 'abc';
}
