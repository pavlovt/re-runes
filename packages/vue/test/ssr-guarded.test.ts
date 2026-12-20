// @vitest-environment node
// What the guard of a server build reaches: a write is refused while a request renders to module
// state however it is got: through a read, an iterator, an array method, a getter. State that a
// request made is its own, and the guarded objects still behave as Vue's.
import { computed, createSSRApp, defineComponent, h, isReactive, toRaw, toRef } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { beforeEach, describe, expect, it } from 'vitest';
import { reactive, ref } from '@re-runes/vue/guarded';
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
type Users = Map<string, { name: string }> & {
  getOrInsert(key: string, value: { name: string }): { name: string };
  getOrInsertComputed(key: string, make: (key: string) => { name: string }): { name: string };
};
type Newer = Item[] & { findLast(test: (item: Item) => boolean): Item | undefined; toSorted(): Item[] };
const users = () => store.users as unknown as Users;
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

// Not in Node 22: the same as the spec has them.
const proto = Map.prototype as unknown as Record<string, unknown>;
proto['getOrInsert'] ??= function (this: Map<unknown, unknown>, k: unknown, v: unknown) {
  if (!this.has(k)) this.set(k, v);
  return this.get(k);
};
proto['getOrInsertComputed'] ??= function (this: Map<unknown, unknown>, k: unknown, f: (k: unknown) => unknown) {
  if (!this.has(k)) this.set(k, f(k));
  return this.get(k);
};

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

  it('refuses the ES2025 getOrInsert when it would write, and not when the key is there', async () => {
    expect(await render(() => void users().getOrInsert('new', { name: 'n' }))).toBe('refused');
    expect(store.users.has('new')).toBe(false);
    expect(await render(() => void users().getOrInsertComputed('new', () => ({ name: 'n' })))).toBe('refused');
    expect(await render(() => void (users().getOrInsert('id', { name: 'n' }).name = 'changed'))).toBe('refused');
    let seen: unknown;
    expect(await render(() => (seen = users().getOrInsert('id', { name: 'n' }).name))).toBe('allowed');
    expect(seen).toBe('Ann');
    let called = 0;
    expect(await render(() => void users().getOrInsertComputed('id', () => (called++, { name: 'n' })))).toBe('allowed');
    expect(called).toBe(0);
  });

  it('lets getOrInsert work outside a render, as `Map` does', () => {
    const added = users().getOrInsert('new', { name: 'n' });
    expect(added.name).toBe('n');
    expect(users().getOrInsert('new', { name: 'other' })).toBe(added);
    expect(users().getOrInsertComputed('computed', (k) => ({ name: k })).name).toBe('computed');
    expect(isReactive(store.users.get('new'))).toBe(true);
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
