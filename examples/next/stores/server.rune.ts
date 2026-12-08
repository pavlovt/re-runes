// Module state used by Server Components, Server Actions and route handlers. On
// the server there is one copy of it for every request.
import { $derived, $state } from '@re-runes/react';

export class Tally {
  count = $state(1);
  double = $derived(this.count * 2);
}

export const tally = new Tally();

export const visitors = $state({ names: [] as string[] });

export const saved = $state({ items: [] as string[] });

export function record(name: string) {
  visitors.names.push(name);
}

export function createSum(start: number) {
  let total = $state(start);
  return {
    add(n: number) {
      total += n;
    },
    get total() {
      return total;
    },
  };
}
