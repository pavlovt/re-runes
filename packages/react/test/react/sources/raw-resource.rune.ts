import { $state } from '@re-runes/react';
import { resource, type Resource } from '@re-runes/react/reactivity';
export let answer: (v: string[]) => void = () => {};
export class Cat {
  products: Resource<string[]>;
  constructor() {
    this.products = $state.raw(resource(() => new Promise<string[]>((r) => { answer = r; })));
  }
}
export const cat = new Cat();
