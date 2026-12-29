// `bindResource` binds Vue's `resource` (M64): the source reads a ref, and what the client calls old is asked for again.
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { bindResource, fetchClient } from '../src/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

it('a component shows a bound resource, follows its source, and hears the client', async () => {
  const asked: string[] = [];
  const olds = new Set<() => void>();
  const client = fetchClient({
    baseURL: '/api',
    fetch: (async (url: RequestInfo | URL) => {
      asked.push(String(url));
      return Response.json({ at: String(url), n: asked.length });
    }) as typeof fetch,
  });
  const resource = bindResource({
    ...client,
    follow(old) {
      olds.add(old);
      return () => olds.delete(old);
    },
  });
  const done = ref(false);
  const Todos = defineComponent(() => {
    const todos = resource<{ at: string; n: number }>(() => ({ url: '/todos', query: { done: done.value } }), {
      staleTime: Infinity,
    });
    return () => h('p', todos.current ? `${todos.current.at} ${todos.current.n}` : 'loading');
  });
  const w = mount(Todos);
  await settle();
  expect(w.text()).toBe('/api/todos?done=false 1');

  done.value = true;
  await settle();
  expect(w.text()).toBe('/api/todos?done=true 2');

  expect(olds.size).toBe(1);
  for (const old of olds) old();
  await settle();
  expect(w.text()).toBe('/api/todos?done=true 3');

  w.unmount();
  await settle();
  expect(olds.size).toBe(0);
});
