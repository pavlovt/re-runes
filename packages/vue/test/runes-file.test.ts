// A rune file that imports from `@re-runes/core/runes`, as Vue runs it.
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { ended, steps } from '../../core/test/runes/index';
import { shown } from '../../core/test/runes/store.rune';
import * as runes from '../../core/src/runes';
import * as reactivity from '../../core/src/runes-reactivity';
import * as window from '../../core/src/runes-window';
import * as ownRunes from '../src/index';
import * as ownReactivity from '../src/reactivity';
import * as ownWindow from '../src/window';

it('one rune file for every framework', async () => {
  const w = mount(defineComponent(() => () => h('p', shown())));
  expect(w.text()).toBe('0 - closed true none');
  for (const [name, step, text] of steps) {
    step();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
    expect(w.text(), name).toBe(text);
  }
  expect(ended()).toEqual({ asked: ['saved'], logged: [0, 2] });
  w.unmount();
});

it('the package has every name of `@re-runes/core/runes`, with a type that fits', () => {
  // A name that is missing here, or is of another type, is a type error.
  const all: [typeof runes, typeof reactivity, typeof window] = [ownRunes, ownReactivity, ownWindow];
  for (const [i, shared] of [runes, reactivity, window].entries()) {
    expect(Object.keys(all[i]!)).toEqual(expect.arrayContaining(Object.keys(shared)));
  }
});
