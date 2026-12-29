// What M62 found in React, for an instance that an effect uses and for one that hides a resource.
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { Hidden, use } from './sources/instances.rune';

it('an effect that uses an instance runs again for what it read of it only', async () => {
  const hidden = new Hidden();
  const log: string[] = [];
  const w = mount(defineComponent(() => (use(hidden, log), () => h('p', hidden.hits))));
  await nextTick();
  expect(log).toEqual(['open', 'text ']);
  hidden.hits = 7;
  await nextTick();
  expect(w.text()).toBe('7');
  expect(log).toEqual(['open', 'text ']);
  hidden.text = 'a';
  await nextTick();
  expect(log).toEqual(['open', 'text ', 'text a']);
  w.unmount();
});

it('a resource in a #private field starts when a component reads it through a getter', async () => {
  const hidden = new Hidden();
  const w = mount(defineComponent(() => () => h('p', hidden.data.current ?? 'loading')));
  expect(w.text()).toBe('loading');
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
  expect(w.text()).toBe('answer');
  w.unmount();
});
