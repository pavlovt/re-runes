import { $state } from '@re-runes/react';

export const gaps = $state({ items: [] as string[], owner: 'ann', theme: 'dark' });

export class Box {
  label = $state('a');
  other = $state(1);
}

export const box = new Box();
