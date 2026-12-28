// @vitest-environment node
// What the guard of a server build reaches: a write is refused while a request renders to module
// state however it is got: through a read, an iterator, an array method, a getter. State that a
// request made is its own, and the guarded objects still behave as Vue's.
import { computed, createSSRApp, defineComponent, h, isReactive, renderList, reactive as vueReactive, toRaw, toRef } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { beforeEach, describe, expect, it } from 'vitest';
import { reactive, ref, shallowRef } from '@re-runes/vue/internal/guarded';
import LoopChild from './sources/LoopChild.vue';
import LoopList from './sources/LoopList.vue';
import { outcomes, shared as looped } from './sources/loop-store.rune';
import { ReactiveMap, ReactiveSet } from '@re-runes/vue/reactivity';

const refused = /module-level state was changed while rendering on the server/;

/** Runs `setup` in a render, with the error caught in it (Vue leaves the instance set when `setup` throws). */
async function render(setup: () => void): Promise<'allowed' | 'refused' | Error> {
  let result: 'allowed' | 'refused' | Error = 'allowed';
  await renderToString(
    createSSRApp(
      defineComponent({
        setup() {
          try {
            setup();
          } catch (error) {
            result = refused.test((error as Error).message) ? 'refused' : (error as Error);
          }
          return () => h('p');
        },
      }),
    ),
  );
  return result;
}

type Item = { n: number };
// Not in the library that the project is typed against.
type GetOrInsert = { getOrInsert(key: string, value: Item): Item; getOrInsertComputed(key: string, make: (key: string) => Item): Item };
type Newer = Item[] & { findLast(test: (item: Item) => boolean): Item | undefined; toSorted(): Item[] };
const newer = () => store.list as unknown as Newer;
const key = {};
const make = () =>
  reactive({
    users: new Map([['id', { name: 'Ann' }]]),
    tags: new Set<Item>([{ n: 1 }]),
    weak: new WeakMap<object, Item>([[key, { n: 1 }]]),
    list: [{ n: 0 }, { n: 5 }] as Item[],
    plain: { n: 0 },
    count: 0,
    get bump() {
      return this.count++;
    },
  });
// Made before any request, so that they are shared. A test may change them: they are made again for each.
let store = make();
let rmap = new ReactiveMap<string, Item>([['k', { n: 1 }]]);
let rset = new ReactiveSet<Item>([{ n: 1 }]);
let box = ref({ n: 0 });
const beforeEachState = () => {
  store = make();
  rmap = new ReactiveMap([['k', { n: 1 }]]);
  rset = new ReactiveSet([{ n: 1 }]);
  box = ref({ n: 0 });
};
beforeEach(beforeEachState);

const writes: Record<string, () => unknown> = {
  'a plain field': () => store.plain.n++,
  'a Map: set': () => store.users.set('x', { name: 'x' }),
  'a Map: an item from get': () => (store.users.get('id')!.name = 'Bob'),
  'a Map: items from values()': () => {
    for (const user of store.users.values()) user.name = 'Z';
  },
  'a Map: items from entries()': () => {
    for (const [, user] of store.users.entries()) user.name = 'Z';
  },
  'a Map: items from for...of': () => {
    for (const [, user] of store.users) user.name = 'Z';
  },
  'a Map: items from forEach': () => store.users.forEach((user) => (user.name = 'Z')),
  'a Set: items from for...of': () => {
    for (const tag of store.tags) tag.n++;
  },
  'a Set: items from forEach': () => store.tags.forEach((tag) => tag.n++),
  'a WeakMap: an item from get': () => store.weak.get(key)!.n++,
  'a getter that writes': () => store.bump,
  'setPrototypeOf': () => Object.setPrototypeOf(store.plain, { x: 1 }),
  'preventExtensions': () => Object.preventExtensions(store.plain),
  'an array: an item': () => store.list[0]!.n++,
  'an array: push': () => store.list.push({ n: 1 }),
  'an array: items from forEach': () => store.list.forEach((item) => item.n++),
  'an array: find': () => store.list.find((item) => item.n === 5)!.n++,
  'an array: findLast': () => newer().findLast(() => true)!.n++,
  'an array: filter': () => (store.list.filter(() => true)[0]!.n += 1),
  'an array: map': () => store.list.map((item) => item)[0]!.n++,
  'an array: some': () => store.list.some((item) => (item.n++, false)),
  'an array: reduce': () => store.list.reduce((sum, item) => (item.n++, sum), 0),
  'an array: for...of': () => {
    for (const item of store.list) item.n++;
  },
  'an array: values()': () => {
    for (const item of store.list.values()) item.n++;
  },
  'an array: entries()': () => {
    for (const [, item] of store.list.entries()) item.n++;
  },
  'an array: at': () => store.list.at(-1)!.n++,
  'an array: slice': () => store.list.slice()[0]!.n++,
  'an array: toSorted': () => newer().toSorted()[0]!.n++,
  'an array: concat': () => store.list.concat([])[0]!.n++,
  'an array: spread': () => [...store.list][0]!.n++,
  'Object.values': () => (Object.values(store).find((v) => v && (v as Item).n !== undefined && !Array.isArray(v)) as Item).n++,
  'toRef': () => toRef(store, 'plain').value.n++,
  'computed': () => computed(() => store.plain).value.n++,
  'a ref: a field of the value': () => box.value.n++,
  'a ref: the value': () => (box.value = { n: 5 }),
  'ReactiveMap: set': () => rmap.set('k', { n: 2 }),
  'ReactiveMap: an item from get': () => rmap.get('k')!.n++,
  'ReactiveMap: delete': () => rmap.delete('k'),
  'ReactiveMap: clear': () => rmap.clear(),
  'ReactiveSet: add': () => rset.add({ n: 2 }),
  'ReactiveSet: delete': () => rset.delete([...rset][0]!),
  'ReactiveSet: items from for...of': () => {
    for (const item of rset) item.n++;
  },
  'ReactiveSet: items from forEach': () => rset.forEach((item) => item.n++),
};

describe('what a request may not write while it renders', () => {
  it.each(Object.keys(writes))('%s', async (name) => {
    expect(await render(() => void writes[name]!())).toBe('refused');
  });

  it('deletes from a ReactiveSet outside a render', () => {
    const item = [...rset][0]!;
    expect(rset.delete(item)).toBe(true);
    expect(rset.size).toBe(0);
  });

  it('still lets it write the same state outside a render', () => {
    for (const name of Object.keys(writes)) {
      beforeEachState();
      expect(() => writes[name]!(), name).not.toThrow();
    }
  });

  it('refuses a chain of set calls at the first', async () => {
    expect(await render(() => void store.users.set('a', { name: 'a' }).set('b', { name: 'b' }))).toBe('refused');
    expect(store.users.has('a')).toBe(false);
  });

  it('refuses getOrInsert of a ReactiveMap when it would write, and not when the key is there', async () => {
    const map = rmap as unknown as GetOrInsert;
    expect(await render(() => void map.getOrInsert('new', { n: 9 }))).toBe('refused');
    expect(rmap.has('new')).toBe(false);
    expect(await render(() => void map.getOrInsertComputed('new', () => ({ n: 9 })))).toBe('refused');
    expect(await render(() => void (map.getOrInsert('k', { n: 9 }).n = 5))).toBe('refused');
    let seen = 0;
    expect(await render(() => (seen = map.getOrInsert('k', { n: 9 }).n))).toBe('allowed');
    expect(seen).toBe(1);
    let called = 0;
    expect(await render(() => void map.getOrInsertComputed('k', () => (called++, { n: 9 })))).toBe('allowed');
    expect(called).toBe(0);
  });

  it('lets getOrInsert of a ReactiveMap work outside a render, as `Map` does, with no polyfill under it', () => {
    const map = rmap as unknown as GetOrInsert;
    const added = map.getOrInsert('new', { n: 7 });
    expect(added.n).toBe(7);
    expect(map.getOrInsert('new', { n: 8 })).toBe(added);
    expect(map.getOrInsertComputed('computed', () => ({ n: 3 })).n).toBe(3);
    expect(isReactive(rmap.get('new'))).toBe(true);
  });
});

describe('functions as values and as keys', () => {
  it('keeps a function that is pushed, found, and removed', () => {
    const fn = () => 1;
    const other = () => 2;
    const handlers = reactive({ list: [] as Array<() => number> });
    handlers.list.push(fn);
    handlers.list.push(other);
    expect(handlers.list.includes(fn)).toBe(true);
    expect(handlers.list.indexOf(fn)).toBe(0);
    expect(handlers.list.includes(handlers.list[0]!)).toBe(true);
    expect(handlers.list[0]).toBe(fn);
    handlers.list.splice(handlers.list.indexOf(fn), 1);
    expect(toRaw(handlers.list).map((h) => h())).toEqual([2]);
    expect(handlers.list[0]!()).toBe(2);
  });

  it('finds a class or a function as a key of a Map, a Set, a WeakMap and a ReactiveMap', () => {
    class A {}
    const fn = () => 1;
    const state = reactive({ map: new Map<unknown, string>([[A, 'a']]), set: new Set<unknown>([fn]), weak: new WeakMap<object, string>([[A, 'w']]) });
    expect(state.map.get(A)).toBe('a');
    expect(state.map.has(A)).toBe(true);
    expect(state.set.has(fn)).toBe(true);
    expect(state.weak.get(A)).toBe('w');
    expect(new ReactiveMap([[A, 'a']]).get(A)).toBe('a');
    expect(new ReactiveSet([fn]).has(fn)).toBe(true);
  });

  it('still wraps the callback of the methods that take one, and checks the items it is given', async () => {
    expect(await render(() => void store.list.forEach((item) => item.n++))).toBe('refused');
    expect(await render(() => void store.list.map((item) => item.n))).toBe('allowed');
  });
});

describe('a subclass of ReactiveMap or ReactiveSet', () => {
  class Counter extends ReactiveMap<string, number> {
    #hits = 0;
    bump(key: string) {
      this.#hits++;
      this.set(key, 1);
      return this.#hits;
    }
    inc(key: string) {
      this.set(key, (this.get(key) ?? 0) + 1);
    }
  }
  class Tags extends ReactiveSet<string> {
    #added = 0;
    addOne(tag: string) {
      this.#added++;
      this.add(tag);
      return this.#added;
    }
  }

  it('can use its private fields and its own methods', () => {
    const counter = new Counter();
    expect(counter.bump('a')).toBe(1);
    expect(counter.bump('b')).toBe(2);
    expect(counter.get('a')).toBe(1);
    expect(counter instanceof Counter && counter instanceof ReactiveMap).toBe(true);
    expect(new Tags().addOne('x')).toBe(1);
  });

  it('refuses a write by its own method while a request renders, when it was made before the request', async () => {
    const counter = new Counter();
    const tags = new Tags();
    expect(await render(() => counter.inc('x'))).toBe('refused');
    expect(await render(() => void counter.bump('x'))).toBe('refused');
    expect(await render(() => void tags.addOne('x'))).toBe('refused');
    expect(counter.size + tags.size).toBe(0);
  });

  it('lets a request write the one that it made itself', async () => {
    let seen = 0;
    expect(await render(() => (seen = new Counter().bump('a') + new Tags().addOne('b')))).toBe('allowed');
    expect(seen).toBe(2);
  });
});

describe('what a method gives back is not labelled with the state that it was read from', () => {
  it('lets a request write its own reactive objects that went through map, flatMap, concat and reduce of module state', async () => {
    const shared = reactive({ cols: ['a'], items: [{ n: 0 }] });
    const result = await render(() => {
      const mine = vueReactive({ a: { n: 0 } });
      shared.cols.map((c) => mine[c as 'a'])[0]!.n++;
      shared.cols.flatMap((c) => [mine[c as 'a']])[0]!.n++;
      shared.cols.reduce((all, c) => (all.push(mine[c as 'a']), all), [] as Array<{ n: number }>)[0]!.n++;
      shared.items.concat(vueReactive([{ n: 0 }])).at(-1)!.n++;
    });
    expect(result).toBe('allowed');
  });

  it('gives the accumulator of reduce back as it is, and still refuses the items of the module array', async () => {
    const shared = reactive({ items: [{ n: 0 }] });
    const acc: unknown[] = [];
    expect(shared.items.reduce((all, item) => (all.push(item), all), acc)).toBe(acc);
    expect(await render(() => void shared.items.reduce((sum, item) => (item.n++, sum), 0))).toBe('refused');
    expect(await render(() => void (shared.items.concat([])[0]!.n += 1))).toBe('refused');
  });
});

describe('shallowRef', () => {
  it('gives a ref back as it is, as Vue does', () => {
    const r = ref(1);
    expect(shallowRef(r)).toBe(r);
  });
});

describe('what a request may do', () => {
  it('reads module state, and does not write what it made itself', async () => {
    let seen = '';
    const result = await render(() => {
      seen = [store.list.map((item) => item.n).join(), [...store.users.keys()], store.users.size, store.users.has('id'), store.list.length, JSON.stringify(store.plain), rmap.size, rset.size].join('|');
      const mine = reactive({ a: [{ n: 0 }], m: new Map([[1, { x: 1 }]]) });
      mine.a[0]!.n++;
      mine.a.find(() => true)!.n++;
      mine.m.get(1)!.x++;
      for (const [, v] of mine.m) v.x++;
      mine.a.forEach((item) => item.n++);
      const local = new ReactiveMap<number, Item>();
      local.set(1, { n: 1 });
      local.get(1)!.n++;
      const mineRef = ref({ n: 0 });
      mineRef.value.n++;
    });
    expect(result).toBe('allowed');
    expect(seen).toBe('0,5|id|1|true|2|{"n":0}|1|1');
  });
});

describe('the guarded objects stay as Vue makes them', () => {
  it('give the same object for the same item, whichever way it is reached', () => {
    expect(store.list.indexOf(store.list[0]!)).toBe(0);
    expect(store.list.includes(store.list.find(() => true)!)).toBe(true);
    expect(store.users.get('id')).toBe(store.users.get('id'));
    expect([...store.users.values()][0]).toBe(store.users.get('id'));
    expect(store.list.find(() => true)).toBe(store.list[0]);
    let third: unknown;
    store.list.forEach((_, __, all) => (third = all));
    expect(third).toBe(store.list);
    expect(store.users.set('a', { name: 'a' })).toBe(store.users);
  });

  it('find an item that was pushed as the plain object', () => {
    const plain = { n: 1 };
    store.list.push(plain);
    expect(store.list.includes(plain)).toBe(true);
    expect(toRaw(store.plain)).not.toBe(store.plain);
  });

  it('keep ReactiveMap and ReactiveSet a Map and a Set of their own class', () => {
    expect(rmap instanceof ReactiveMap && rmap instanceof Map).toBe(true);
    expect(rset instanceof ReactiveSet && rset instanceof Set).toBe(true);
  });

  it('make ref of a ref the ref itself, as Vue does', () => {
    expect(ref(box)).toBe(box);
  });
});

describe('what the guard does not reach', () => {
  it('toRaw gives the object that Vue wraps, and a write to it is not checked', async () => {
    expect(await render(() => void toRaw(store.plain).n++)).toBe('allowed');
  });
});

describe('a list in a template', () => {
  it('refuses a write by a child to the item that a v-for of a .vue file gave it', async () => {
    outcomes.length = 0;
    await renderToString(createSSRApp(LoopList));
    expect(outcomes).toEqual(['refused', 'refused']);
  });

  it('does not reach a render function that gives the items out with `renderList`', async () => {
    outcomes.length = 0;
    await renderToString(createSSRApp(defineComponent({ render: () => h('div', renderList(looped.list, (item) => h(LoopChild, { item }))) })));
    expect(outcomes).toEqual(['allowed', 'allowed']);
  });
});
