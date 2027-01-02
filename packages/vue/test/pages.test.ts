// `pages` and `keyed` in Vue: the reads of a list of pages update a template, and a member of a family is not
// released with the component that asks for it first.
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { bindPages, keyed, pages, resource, resourceGroup, type PageContext } from '../src/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => (warn = vi.spyOn(console, 'warn').mockImplementation(() => {})));
afterEach(() => vi.restoreAllMocks());

const next = (last: { next?: number }) => last.next;

it('P13: a template that reads `hasMore` and `loadingMore` updates', async () => {
  const asked: string[] = [];
  let answer!: () => void;
  const name = ref('a');
  const List = defineComponent(() => {
    const list = pages(
      () => name.value,
      (source, { cursor = 1 }: PageContext<number>) => {
        asked.push(`${source}${cursor}`);
        return new Promise<{ id: string; next?: number }>((resolve) => {
          answer = () => resolve({ id: `${source}${cursor}`, next: cursor < 2 ? cursor + 1 : undefined });
        });
      },
      { next, keepPrevious: true, staleTime: Infinity },
    );
    return () =>
      h('div', [
        h('p', list.current?.map(({ id }) => id).join(' ') ?? '-'),
        h('i', String(list.hasMore)),
        h('b', { onClick: () => void list.more() }, String(list.loadingMore)),
      ]);
  });
  const w = mount(List);
  const shows = () => ['p', 'i', 'b'].map((tag) => w.find(tag).text());
  expect(shows()).toEqual(['-', 'false', 'false']);
  answer();
  await settle();
  expect(shows()).toEqual(['a1', 'true', 'false']);
  await w.find('b').trigger('click');
  expect(shows()).toEqual(['a1', 'true', 'true']);
  // A new source value: the old list is still shown, and only the two reads change.
  name.value = 'b';
  await nextTick();
  expect(shows()).toEqual(['a1', 'false', 'false']);
  answer();
  await settle();
  await w.find('b').trigger('click');
  answer();
  await settle();
  expect(shows()).toEqual(['b1 b2', 'false', 'false']);
  expect(asked).toEqual(['a1', 'a2', 'b1', 'b2']);
  w.unmount();
});

it('`bindPages` binds the `pages` of Vue', async () => {
  const bound = bindPages({ send: async (call: { url: string; page?: number }) => ({ id: `${call.url}${call.page ?? 1}` }) });
  const url = ref('/a');
  const List = defineComponent(() => {
    const list = bound<{ id: string }>(() => ({ url: url.value }), {
      next: (_, first) => ({ ...first, page: 2 }),
    });
    return () => h('p', { onClick: () => void list.more() }, list.current?.map(({ id }) => id).join(' ') ?? '-');
  });
  const w = mount(List);
  await settle();
  await w.find('p').trigger('click');
  await settle();
  expect(w.text()).toBe('/a1 /a2');
  url.value = '/b';
  await settle();
  expect(w.text()).toBe('/b1');
  w.unmount();
});

it('K9: a member that a component asked for first still updates after it is gone', async () => {
  const seed = ref(0);
  const things = keyed((id: string) => {
    void seed.value;
    return resource(() => id, async (name) => name.toUpperCase());
  });
  let renders = 0;
  const Thing = defineComponent({
    props: { id: { type: String, required: true } },
    setup: (props) => () => {
      renders++;
      return h('p', things.of(props.id).current ?? 'loading');
    },
  });
  const InSetup = defineComponent(() => {
    const thing = things.of('a');
    return () => h('p', thing.current ?? 'loading');
  });
  const first = mount(InSetup);
  const second = mount(Thing, { props: { id: 'a' } });
  await settle();
  first.unmount();
  things.get('a')!.set('after');
  await settle();
  expect(second.text()).toBe('after');
  await second.setProps({ id: 'b' });
  expect(second.text()).toBe('loading');
  await settle();
  expect(second.text()).toBe('B');
  // What `make` read is not followed by the render that made the member.
  const before = renders;
  seed.value++;
  await settle();
  expect(renders).toBe(before);
  second.unmount();
  const third = mount(Thing, { props: { id: 'b' } });
  things.get('b')!.set('again');
  await settle();
  expect(third.text()).toBe('again');
  third.unmount();
  expect(warn).not.toHaveBeenCalled();
});

it('more members that were read than `max` are kept, and named once', async () => {
  const things = keyed((id: number) => resource(() => id, async (n) => n), { max: 2 });
  const w = mount(defineComponent(() => () => h('p', [1, 2, 3].map((id) => things.of(id).current ?? '-').join(' '))));
  await settle();
  expect(w.text()).toBe('1 2 3');
  w.unmount();
  things.of(4);
  things.of(5);
  expect(things.get(1)).toBeDefined();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(String(warn.mock.calls[0]![0])).toContain('more than 2 resources that were read');
});

it('`max: 0` drops what was never read, and what was read stays and is named (D-36)', async () => {
  const things = keyed((id: number) => resource(() => id, async (n) => n), { max: 0 });
  const w = mount(defineComponent(() => () => h('p', things.of(1).current ?? '-')));
  await settle();
  expect(w.text()).toBe('1');
  w.unmount();
  things.of(2);
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
  things.of(3);
  expect([1, 2, 3].map((id) => things.get(id) !== undefined)).toEqual([true, false, true]);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(String(warn.mock.calls[0]![0])).toContain('more than 0 resources that were read');
});

it('`refetchOnReconnect` asks again when the network returns, also for a list and a member of a family (D-46)', async () => {
  const asked: string[] = [];
  const ask = async (name: string) => (asked.push(name), name);
  const options = { refetchOnReconnect: true };
  const members = keyed((id: string) => resource(() => id, ask, options));
  const Page = defineComponent(() => {
    const one = resource(() => 'one', ask, options);
    const list = pages(() => 'list', ask, { ...options, next: () => undefined });
    return () => h('p', [one.current, list.current?.join(), members.of('member').current].join(' '));
  });
  const w = mount(Page);
  await settle();
  expect(w.text()).toBe('one list member');
  asked.length = 0;
  document.dispatchEvent(new Event('visibilitychange'));
  await settle();
  expect(asked).toEqual([]);
  window.dispatchEvent(new Event('online'));
  await settle();
  expect(asked.sort()).toEqual(['list', 'member', 'one']);
  w.unmount();
});

it('M72, M73, D-31: a template that reads `previous` and `moreError` updates, and a group hears what failed', async () => {
  const name = ref('a');
  const heard: string[] = [];
  let fails = false;
  const app = resourceGroup('app', { onError: (error, of) => heard.push(`${of}: ${(error as Error).message}`) });
  const List = defineComponent(() => {
    const list = pages(
      () => name.value,
      async (source, { cursor = 1 }: PageContext<number>) => {
        if (fails) throw new Error('no');
        return { id: `${source}${cursor}`, next: cursor + 1 };
      },
      { next, keepPrevious: true, name: 'list', groups: [app] },
    );
    return () => h('div', [h('i', String(list.previous)), h('b', { onClick: () => void list.more() }, String(list.moreError))]);
  });
  const w = mount(List);
  const shows = () => ['i', 'b'].map((tag) => w.find(tag).text());
  await settle();
  expect(shows()).toEqual(['false', 'undefined']);
  name.value = 'b';
  await nextTick();
  expect(shows()).toEqual(['true', 'undefined']);
  await settle();
  expect(shows()).toEqual(['false', 'undefined']);
  fails = true;
  await w.find('b').trigger('click');
  await settle();
  expect(shows()).toEqual(['false', 'Error: no']);
  expect(heard).toEqual(['list: no']);
  w.unmount();
});
