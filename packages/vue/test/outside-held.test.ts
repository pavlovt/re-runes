// A value that `createSubscriber` follows, in the fields of a class.
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { Holder, store } from './sources/outside-held.rune';

const WAYS: [string, (x: Holder) => unknown, (n: number) => string][] = [
  ['a $state.raw field', (x) => x.work.n, String],
  ['a $state field', (x) => x.deep.n, String],
  ['a $derived field', (x) => x.n, String],
  ['a getter', (x) => x.got, String],
  ['a method', (x) => x.called(), String],
  ['all of them', (x) => x.all, (n) => [n, n, n, n, n].join()],
];

it.each(WAYS)('through %s', async (_, read, shown) => {
  let x!: Holder;
  const w = mount(
    defineComponent({
      setup() {
        x = new Holder();
        return () => h('i', String(read(x)));
      },
    }),
  );
  expect(w.text()).toBe(shown(0));
  for (const n of [1, 2]) {
    x.from.write(n);
    await nextTick();
    expect(w.text()).toBe(shown(n));
  }
  expect(x.from.log).toEqual({ starts: 1, stops: 0 });
  w.unmount();
  await nextTick();
  expect(x.from.log).toEqual({ starts: 1, stops: 1 });
});

it.each(WAYS)('through %s of an instance of a module', async (_, read, shown) => {
  const w = mount(defineComponent({ setup: () => () => h('i', String(read(store))) }));
  store.from.write(7);
  await nextTick();
  expect(w.text()).toBe(shown(7));
  w.unmount();
  store.from.write(0);
});
