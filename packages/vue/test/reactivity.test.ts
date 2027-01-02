import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { searchParam } from '../src/reactivity';
import Reactive from './sources/Reactive.vue';

// Node 26 has its own localStorage global, which hides jsdom's.
declare const jsdom: { window: Window };
for (const name of ['localStorage', 'sessionStorage'] as const) {
  Object.defineProperty(globalThis, name, { configurable: true, value: jsdom.window[name] });
}

let matches = false;
const listeners = new Set<() => void>();
const media = {
  get matches() {
    return matches;
  },
  addEventListener: (_: string, fn: () => void) => listeners.add(fn),
  removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
};

beforeEach(() => {
  matches = false;
  listeners.clear();
  localStorage.clear();
  window.matchMedia = (() => media) as unknown as typeof window.matchMedia;
  history.replaceState(null, '', '/');
});
afterEach(() => vi.restoreAllMocks());

const text = (w: ReturnType<typeof mount>, id: string) => w.get('#' + id).text();

describe('reactive built-ins from @re-runes/vue/reactivity', () => {
  it('follows ReactiveMap and ReactiveSet', async () => {
    const w = mount(Reactive);
    const { map, set } = w.vm as any;
    expect(text(w, 'map')).toBe('a:2');
    map.set('b', 5);
    map.set('a', 10);
    set.add(2);
    await nextTick();
    expect(text(w, 'map')).toBe('a,b:20');
    expect(text(w, 'set')).toBe('2');
    map.delete('a');
    set.clear();
    await nextTick();
    expect(text(w, 'map')).toBe('b:0');
    expect(text(w, 'set')).toBe('0');
  });

  it('follows ReactiveDate, ReactiveURL and ReactiveURLSearchParams', async () => {
    const w = mount(Reactive);
    const { date, url, params } = w.vm as any;
    expect(text(w, 'date')).toBe('0');
    date.setTime(1000);
    await nextTick();
    expect(text(w, 'date')).toBe('1000');
    expect(date).toBeInstanceOf(Date);

    expect(text(w, 'url')).toBe('https://example.com/p?x=1|1');
    url.searchParams.set('x', '2');
    await nextTick();
    expect(text(w, 'url')).toBe('https://example.com/p?x=2|2');
    url.pathname = '/q';
    await nextTick();
    expect(text(w, 'url')).toBe('https://example.com/q?x=2|2');

    params.append('r', '2');
    await nextTick();
    expect(text(w, 'params')).toBe('q=1&r=2');
  });

  it('follows MediaQuery and releases its listener when the component goes', async () => {
    const w = mount(Reactive);
    expect(text(w, 'media')).toBe('false');
    expect(listeners.size).toBe(1);
    matches = true;
    listeners.forEach((fn) => fn());
    await nextTick();
    expect(text(w, 'media')).toBe('true');
    w.unmount();
    expect(listeners.size).toBe(0);
  });

  it('follows persisted state and writes it to storage', async () => {
    localStorage.setItem('re-runes-test', JSON.stringify({ n: 7 }));
    const w = mount(Reactive);
    expect(text(w, 'saved')).toBe('7');
    (w.vm as any).saved.current.n = 8;
    await nextTick();
    expect(text(w, 'saved')).toBe('8');
    expect(JSON.parse(localStorage.getItem('re-runes-test')!)).toEqual({ n: 8 });
    (w.vm as any).saved.current.n = 9;
    (w.vm as any).saved.flush();
    expect(JSON.parse(localStorage.getItem('re-runes-test')!)).toEqual({ n: 9 });
  });

  it('follows searchParam', async () => {
    history.replaceState(null, '', '/?tab=two');
    const w = mount(Reactive);
    expect(text(w, 'tab')).toBe('two');
    (w.vm as any).tab.current = 'three';
    await nextTick();
    expect(text(w, 'tab')).toBe('three');
    expect(location.search).toBe('?tab=three');
  });

  it('follows the window values', async () => {
    const w = mount(Reactive);
    expect(text(w, 'width')).toBe(String(window.innerWidth));
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 321 });
    window.dispatchEvent(new Event('resize'));
    await nextTick();
    expect(text(w, 'width')).toBe('321');
  });
});

// Checked by the type check only.
export function nullDefault() {
  expectTypeOf(searchParam('q', { default: null }).current).toEqualTypeOf<string | null>();
}

// M69: `ReactiveValue` is exported, for a value of the app's own with `current`.
describe('ReactiveValue', () => {
  it('is followed by a component, and lets go of its listener when the component goes', async () => {
    const { ReactiveValue } = await import('../src/reactivity');
    const { defineComponent, h } = await import('vue');
    let n = 1;
    const mine = new Set<() => void>();
    const Comp = defineComponent({
      setup() {
        const value = new ReactiveValue(
          () => n,
          (update) => {
            mine.add(update);
            return () => mine.delete(update);
          },
          0,
        );
        return () => h('p', String(value.current));
      },
    });
    const w = mount(Comp);
    expect(w.text()).toBe('1');
    expect(mine.size).toBe(1);
    n = 2;
    mine.forEach((update) => update());
    await nextTick();
    expect(w.text()).toBe('2');
    w.unmount();
    expect(mine.size).toBe(0);
  });
});
