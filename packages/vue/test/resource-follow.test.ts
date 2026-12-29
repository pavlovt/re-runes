// `follow` of a resource (M64): it runs while the resource is read. One made in a component ends with it, and one
// made at module level is followed for ever from its first read, as its source is.
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { resource, type Resource } from '../src/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

function app(shared: boolean) {
  const counts = { started: 0, stopped: 0, asked: 0 };
  const followers = new Set<{ invalidate(): Promise<void> }>();
  const make = () =>
    resource(async () => `list ${++counts.asked}`, {
      staleTime: Infinity,
      follow: (followed) => {
        counts.started++;
        followers.add(followed);
        return () => {
          counts.stopped++;
          followers.delete(followed);
        };
      },
    });
  const path = ref('/todos');
  let todos!: Resource<string>;
  if (shared) todos = make();
  const Todos = defineComponent(() => {
    if (!shared) todos = make();
    return () => h('p', todos.current ?? 'loading');
  });
  const w = mount(defineComponent(() => () => (path.value === '/todos' ? h(Todos) : h('p', 'home'))));
  const old = () => {
    for (const follower of followers) void follower.invalidate();
  };
  return { counts, followers, path, w, old };
}

it('one made in a component is followed while the component is there', async () => {
  const { counts, followers, path, w, old } = app(false);
  await settle();
  expect(w.text()).toBe('list 1');
  expect(counts).toMatchObject({ started: 1, stopped: 0 });

  // What follows says that the answers are old: it is asked for again, and Vue shows it.
  old();
  await settle();
  expect(w.text()).toBe('list 2');

  path.value = '/';
  await settle();
  expect(w.text()).toBe('home');
  expect(counts).toMatchObject({ started: 1, stopped: 1 });
  expect(followers.size).toBe(0);
  w.unmount();
});

it('one made at module level is followed from its first read, and goes on after the page', async () => {
  const { counts, path, w, old } = app(true);
  expect(counts.started).toBe(1);
  await settle();
  expect(w.text()).toBe('list 1');
  path.value = '/';
  await settle();
  expect(counts).toMatchObject({ started: 1, stopped: 0 });
  // Nothing shows it, and it still hears: the answer is there when the page comes back.
  old();
  await settle();
  expect(counts.asked).toBe(2);
  path.value = '/todos';
  await settle();
  expect(w.text()).toBe('list 2');
  expect(counts).toMatchObject({ started: 1, stopped: 0 });
  w.unmount();
});
