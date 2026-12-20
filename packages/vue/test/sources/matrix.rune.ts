// Module state of each kind, and a write to each: the matrix of `ssr-matrix.test.ts`. Loaded while the
// first request renders (a lazy route, a `require` in `setup`), or before any request.
import { $derived, $state } from '@re-runes/vue';
import { ReactiveMap, ReactiveSet, resource } from '@re-runes/vue/reactivity';
import { attempt } from './matrix-log';

let count = $state(0);
const doubled = $derived(count * 2);
export const object = $state({ n: 0, inner: { n: 0 } });
export const list = $state([{ n: 0 }]);
export const lookup = $state({ users: new Map([['id', { name: 'Ann' }]]) });

class Cart {
  items = $state(0);
}
const cart = new Cart();

const map = new ReactiveMap<string, { n: number }>([['a', { n: 0 }]]);
const set = new ReactiveSet<{ n: number }>([{ n: 0 }]);
const data = resource(async () => 1, { initial: 0 });

/** One write to each kind of module state. */
export const writes: Record<string, () => void> = {
  'let $state': () => count++,
  '$state object': () => object.n++,
  '$state object, nested': () => object.inner.n++,
  '$state array: an item': () => list[0]!.n++,
  '$state array: push': () => list.push({ n: 1 }),
  'a Map in $state: set': () => lookup.users.set('x', { name: 'X' }),
  'a Map in $state: an item from get': () => (lookup.users.get('id')!.name = 'Bob'),
  'class instance with a rune field': () => cart.items++,
  'ReactiveMap: set': () => map.set('b', { n: 1 }),
  'ReactiveMap: an item from get': () => map.get('a')!.n++,
  'ReactiveMap: an item from values()': () => void [...map.values()].forEach((item) => item.n++),
  'ReactiveSet: add': () => set.add({ n: 1 }),
  'ReactiveSet: an item from for...of': () => {
    for (const item of set) item.n++;
  },
  'resource: set': () => data.set(5),
};

/** What a $derived of module state shows. */
export const readDoubled = () => doubled;
export const readers = { count: () => count, map: () => map.size, set: () => set.size, cart: () => cart.items, data: () => data.current };

// The body may write its own state.
for (const [label, write] of Object.entries(writes)) attempt(`body: ${label}`, write);
