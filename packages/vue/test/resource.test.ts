import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick, ref } from 'vue';
import { expect, expectTypeOf, it, vi } from 'vitest';
import { resource } from '@re-runes/vue/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

it('follows a resource: loading, then data, then a refetch', async () => {
  const answers: ((value: string) => void)[] = [];
  const signals: AbortSignal[] = [];
  const data = resource(
    () => 'a',
    (arg, { signal }) => {
      signals.push(signal);
      return new Promise<string>((resolve) => answers.push((value) => resolve(arg + value)));
    },
  );
  const shown = ref(true);
  const View = defineComponent(() => () =>
    shown.value ? h('p', { id: 'r' }, `${data.loading ? 'loading' : 'done'}:${data.current ?? '-'}`) : null,
  );
  const w = mount(View);
  expect(w.get('#r').text()).toBe('loading:-');
  answers[0]!('1');
  await settle();
  await nextTick();
  expect(w.get('#r').text()).toBe('done:a1');

  void data.refetch();
  await nextTick();
  expect(w.get('#r').text()).toBe('loading:a1');
  answers[1]!('2');
  await settle();
  await nextTick();
  expect(w.get('#r').text()).toBe('done:a2');
  // Methods are not reads.
  expect(data.dehydrate()).toEqual({ key: '"a"', data: 'a2' });
  expect(typeof data.load).toBe('function');

  void data.refetch();
  w.unmount();
  expect(signals).toHaveLength(3);
});

it('follows a source that reads Vue state', async () => {
  const id = ref('a');
  const arg: string[] = [];
  const data = resource(
    () => id.value,
    (value) => {
      arg.push(value);
      return Promise.resolve(value.toUpperCase());
    },
  );
  const View = defineComponent(() => () => h('p', { id: 'r' }, `${data.loading ? 'loading' : 'done'}:${data.current ?? '-'}`));
  const w = mount(View);
  await settle();
  await nextTick();
  expect(w.get('#r').text()).toBe('done:A');
  id.value = 'b';
  await settle();
  await nextTick();
  expect(w.get('#r').text()).toBe('done:B');
  expect(arg).toEqual(['a', 'b']);
  id.value = 'a';
  await settle();
  await nextTick();
  expect(w.get('#r').text()).toBe('done:A');
  expect(arg).toEqual(['a', 'b', 'a']);
  w.unmount();
});

it('a resource made at module level keeps following its source when the component that read it first goes', async () => {
  const id = ref('a');
  const asked: string[] = [];
  const data = resource(
    () => id.value,
    (value) => {
      asked.push(value);
      return Promise.resolve(value.toUpperCase());
    },
  );
  // A reads it in `setup`, as the first reader.
  const A = defineComponent(() => {
    const seen = data.loading;
    return () => h('i', { id: 'a' }, String(seen));
  });
  const B = defineComponent(() => () => h('p', { id: 'b' }, `${data.current ?? '-'}`));
  const showA = ref(true);
  const Host = defineComponent(() => () => [showA.value ? h(A) : null, h(B)]);
  const w = mount(Host);
  await settle();
  await nextTick();
  expect(w.get('#b').text()).toBe('A');

  showA.value = false;
  await nextTick();
  id.value = 'b';
  await settle();
  await nextTick();
  expect(asked).toEqual(['a', 'b']);
  expect(w.get('#b').text()).toBe('B');
  w.unmount();
});

it('stops following the source when the component that made the resource goes', async () => {
  const id = ref('a');
  const asked: string[] = [];
  let data!: ReturnType<typeof resource<string, string>>;
  const View = defineComponent(() => {
    data = resource(
      () => id.value,
      (value) => {
        asked.push(value);
        return Promise.resolve(value);
      },
    );
    return () => h('p', {}, data.current ?? '-');
  });
  const w = mount(View);
  await settle();
  w.unmount();
  await settle();
  id.value = 'b';
  await settle();
  expect(asked).toEqual(['a']);
});

it('a source that throws is an error, not an exception in the write that caused it', async () => {
  const bad = ref(false);
  const data = resource(
    () => {
      if (bad.value) throw new Error('bad source');
      return 'a';
    },
    (value) => Promise.resolve(value),
  );
  const View = defineComponent(() => () => h('p', { id: 'r' }, `${data.current ?? '-'}:${String((data.error as Error | undefined)?.message)}`));
  const w = mount(View);
  await settle();
  await nextTick();
  expect(w.get('#r').text()).toBe('a:undefined');
  expect(() => (bad.value = true)).not.toThrow();
  await settle();
  await nextTick();
  expect(w.get('#r').text()).toBe('-:bad source');
  w.unmount();
});

it('types: current is T with initial, T | undefined without', () => {
  const withInitial = resource(() => 1, () => Promise.resolve('x'), { initial: 'y' });
  expectTypeOf(withInitial.current).toEqualTypeOf<string>();
  const without = resource(() => 1, () => Promise.resolve('x'));
  expectTypeOf(without.current).toEqualTypeOf<string | undefined>();
  const aloneInitial = resource(() => Promise.resolve(1), { initial: 0 });
  expectTypeOf(aloneInitial.current).toEqualTypeOf<number>();
  const alone = resource(() => Promise.resolve(1));
  expectTypeOf(alone.current).toEqualTypeOf<number | undefined>();
});

it('clear is a method, not a read: it drops the data of a user', async () => {
  const user = ref<string | undefined>('ann');
  const asked: string[] = [];
  const data = resource(
    () => user.value,
    (name) => {
      asked.push(name);
      return Promise.resolve(`${name}'s orders`);
    },
    { staleTime: Infinity },
  );
  const View = defineComponent(() => () => h('p', { id: 'r' }, data.current ?? '-'));
  const w = mount(View);
  await settle();
  await nextTick();
  expect(w.get('#r').text()).toBe("ann's orders");

  user.value = undefined;
  data.clear();
  await settle();
  await nextTick();
  expect(w.get('#r').text()).toBe('-');
  user.value = 'ann';
  await settle();
  await nextTick();
  // Fetched again, not shown from the cache.
  expect(asked).toEqual(['ann', 'ann']);
  expect(w.get('#r').text()).toBe("ann's orders");
  w.unmount();
});

it('a fetcher alone does not follow the Vue state it reads, and warns in development', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const page = ref(1);
  const asked: number[] = [];
  const data = resource(
    () => {
      asked.push(page.value);
      return Promise.resolve(page.value * 10);
    },
    { name: 'pages' },
  );
  let renders = 0;
  const View = defineComponent(() => () => (renders++, h('p', { id: 'r' }, String(data.current ?? '-'))));
  const w = mount(View);
  await settle();
  await nextTick();
  expect(w.get('#r').text()).toBe('10');
  const before = renders;

  page.value = 2;
  await settle();
  await nextTick();
  expect(asked).toEqual([1]);
  // The component that started the fetcher does not follow what the fetcher read.
  expect(renders).toBe(before);
  const warned = () => warn.mock.calls.filter((call) => String(call[0]).includes('pages')).length;
  expect(warned()).toBe(1);

  await data.refetch();
  expect(asked).toEqual([1, 2]);
  expect(warned()).toBe(1);
  w.unmount();
  warn.mockRestore();
});

// M67: the way for a loader to see a failed request, on the server too.
it('load({ throw: true }) rejects with what the request threw', async () => {
  const down = new Error('down');
  const failing = resource(
    () => 'a',
    async () => {
      throw down;
    },
  );
  await expect(failing.load({ throw: true })).rejects.toBe(down);
  await expect(failing.load()).resolves.toBeUndefined();
});
