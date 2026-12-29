import { $state } from '@re-runes/react';
import { resource, resourceGroup, searchParam } from '@re-runes/react/reactivity';

export const page = searchParam('page', { default: 1, parse: Number });
export const route = $state({ id: 'shirt' });
export const asked: string[] = [];
export const visitor = resourceGroup('visitor', { clearOnRestore: true });

export const product = resource(
  () => route.id,
  async (id) => {
    asked.push(id);
    return { id, stock: 5 };
  },
  { staleTime: Infinity, groups: [visitor] },
);
export const cart = resource(
  async () => {
    asked.push('cart');
    return { lines: 1 };
  },
  { staleTime: Infinity, groups: [visitor] },
);

/** Asked for on its own page only, wherever it is read. */
export const wishes = resource(async () => (asked.push('wishes'), 1), { when: () => route.id === 'wishes' });
