import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { describe, expect, it } from 'vitest';
import Counter from './sources/Counter.vue';
import Todos from './sources/Todos.vue';
import Cart from './sources/Cart.vue';
import Field from './sources/Field.vue';
import Props from './sources/Props.vue';

const text = (w: ReturnType<typeof mount>, sel: string) => w.get(sel).text();

describe('components', () => {
  it('runs $state, $derived and $effect in a <script setup>', async () => {
    const w = mount(Counter);
    expect(text(w, '#counter')).toBe('0 / 0 even');
    await w.get('#counter').trigger('click');
    expect(text(w, '#counter')).toBe('1 / 2 odd');
    await nextTick();
    expect(document.title).toBe('Count: 1');
    expect(text(w, '#log')).toBe('2');
    await w.get('#reset').trigger('click');
    expect(text(w, '#counter')).toBe('0 / 0 even');
  });

  it('follows classes with rune fields in a list', async () => {
    const w = mount(Todos);
    expect(w.findAll('li').map((l) => l.text())).toEqual(['[ ] a', '[ ] b']);
    expect(text(w, '#left')).toBe('2 left');
    await w.findAll('li')[0]!.trigger('click');
    expect(w.findAll('li').map((l) => l.text())).toEqual(['[x] a', '[ ] b']);
    expect(text(w, '#left')).toBe('1 left');
    await w.get('#draft').setValue('c');
    await w.get('#addtodo').trigger('click');
    expect(w.findAll('li').map((l) => l.text())).toEqual(['[x] a', '[ ] b', '[ ] c']);
    expect((w.get('#draft').element as HTMLInputElement).value).toBe('');
  });

  it('shares module state and runs a root effect', async () => {
    const w = mount(Cart);
    expect(text(w, '#add')).toBe('Add 0 (0) added=0');
    await w.get('#add').trigger('click');
    expect(text(w, '#add')).toBe('Add 3 (1) added=1');
    await w.get('#pushdirect').trigger('click');
    expect(text(w, '#add')).toBe('Add 4 (2) added=1');
    await nextTick();
    expect((globalThis as any).__cartTotal).toBe(4);
  });

  it('derives from props', async () => {
    const w = mount(Field, { props: { label: 'L', modelValue: 'ab' } });
    expect(text(w, '#shout')).toBe('AB');
    await w.setProps({ modelValue: 'xy' });
    expect(text(w, '#shout')).toBe('XY');
  });

  it('derives from destructured props with a default', async () => {
    const w = mount(Props, { props: { label: 'a' } });
    expect(text(w, '#props')).toBe('A1 0');
    await w.setProps({ label: 'b', n: 5 });
    expect(text(w, '#props')).toBe('B5 0');
    await w.get('#props').trigger('click');
    expect(text(w, '#props')).toBe('B5 1');
  });
});
