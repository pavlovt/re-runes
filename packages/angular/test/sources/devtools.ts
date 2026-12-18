import { $state } from '@re-runes/angular';

export const cart = $state({ items: ['a'], owner: 'ann' });

export class Store {
  items = $state(['a']);
}
