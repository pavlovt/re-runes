// Audit M48 (VUE-1, VUE-2.2, VUE-3.2, VUE-4, VUE-5.1, VUE-6, SEC-5.4): what the runtime leaks or repeats.
import { defineComponent, effectScope, h, isReactive, nextTick, reactive, ref, shallowRef, watchEffect } from 'vue';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { effectRoot, snapshot, writableDerived } from '../src/internal.ts';
import { proxy, snapshot as coreSnapshot } from '@re-runes/core';
import { bridged } from '../src/bridge.ts';
import { ReactiveURL } from '../src/reactivity.ts';

const tick = async (n = 5) => {
  for (let i = 0; i < n; i++) {
    await Promise.resolve();
    await nextTick();
  }
};

/** How many effects follow a ref (Vue 3.5 keeps them as a linked list on its `dep`). */
function subscribers(source: unknown): number {
  let n = 0;
  for (let link = (source as { dep: { subs?: { prevSub?: unknown } } }).dep.subs; link; link = (link as { prevSub?: typeof link }).prevSub) n++;
  return n;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('a $derived that is assigned (VUE-1)', () => {
  it('does not run its function with no reader', () => {
    const source = ref(1);
    let calls = 0;
    writableDerived(() => (calls++, source.value * 2));
    source.value = 2;
    source.value = 3;
    expect(calls).toBe(0);
  });

  it('leaves no subscriber behind outside a scope', () => {
    const source = ref(1);
    const derived = writableDerived(() => source.value * 2);
    expect(subscribers(source)).toBe(0);
    derived.value = 50;
    expect(derived.value).toBe(50);
    expect(subscribers(source)).toBe(0);
  });

  it('leaves nothing behind when the scope that read it stops', () => {
    const source = ref(1);
    const derived = writableDerived(() => source.value * 2);
    const scope = effectScope();
    scope.run(() => watchEffect(() => void derived.value));
    expect(subscribers(source)).toBe(1);
    scope.stop();
    expect(subscribers(source)).toBe(0);
  });

  it('holds the assigned value until what it reads changes, and tells readers of both', async () => {
    const source = ref(1);
    const derived = writableDerived(() => source.value * 2);
    const seen: number[] = [];
    const stop = watchEffect(() => void seen.push(derived.value));
    derived.value = 100;
    await nextTick();
    expect(derived.value).toBe(100);
    source.value = 2;
    await nextTick();
    expect(derived.value).toBe(4);
    derived.value = 7;
    await nextTick();
    expect(seen).toEqual([2, 100, 4, 7]);
    stop();
  });

  it('gives the new derived value when it is assigned again after a change', () => {
    const source = ref(1);
    const derived = writableDerived(() => source.value * 2);
    derived.value = 100;
    source.value = 5;
    derived.value = 200;
    expect(derived.value).toBe(200);
    source.value = 6;
    expect(derived.value).toBe(12);
  });
});

describe('a $derived that is assigned, whose function throws (VUE-1)', () => {
  const make = () => {
    const list = ref<{ name: string }[]>([]);
    const derived = writableDerived(() => list.value[0]!.name);
    return { list, derived };
  };

  it('throws the real error on a read, and not on a write', () => {
    const { derived } = make();
    expect(() => derived.value).toThrow(/reading 'name'/);
    expect(() => (derived.value = 'x')).not.toThrow();
    expect(derived.value).toBe('x');
  });

  it('shows a later write to its readers', async () => {
    const { derived } = make();
    const seen: string[] = [];
    const stop = watchEffect(() => {
      try {
        seen.push(derived.value);
      } catch {
        seen.push('error');
      }
    });
    derived.value = 'first';
    await nextTick();
    expect(seen).toEqual(['error', 'first']);
    stop();
  });

  it('gives the value again when the inputs change', () => {
    const { list, derived } = make();
    expect(() => derived.value).toThrow();
    list.value = [{ name: 'a' }];
    expect(derived.value).toBe('a');
  });
});

describe('a value that the bridge follows (VUE-2.2)', () => {
  it('makes at most one deep read per change, however often it is read', async () => {
    const state = proxy({ a: { b: 1 } });
    let deep = 0;
    // What a bridge reads for a tree: a copy of all of it.
    const watched = bridged({ get current() { return state; } }, () => (deep++, coreSnapshot(state)));
    const Comp = defineComponent({ setup: () => () => h('div', String(watched.current.a.b)) });
    const wrapper = mount(Comp);
    await tick();
    expect(wrapper.text()).toBe('1');
    expect(deep).toBe(1);
    for (let i = 0; i < 5; i++) void watched.current.a.b;
    expect(deep).toBe(1);
    state.a.b = 2;
    await tick();
    expect(wrapper.text()).toBe('2');
    expect(deep).toBe(2);
    for (let i = 0; i < 5; i++) void watched.current.a.b;
    expect(deep).toBe(2);
    wrapper.unmount();
  });
});

describe('the searchParams of a ReactiveURL (VUE-3.2)', () => {
  it('stops with the component that made the URL', async () => {
    let url!: ReactiveURL;
    const Comp = defineComponent({
      setup() {
        url = new ReactiveURL('https://a.com/?x=1');
        return () => h('div', url.href + url.searchParams.get('x'));
      },
    });
    const wrapper = mount(Comp);
    await tick();
    wrapper.unmount();
    await tick();
    let hrefRuns = 0;
    let paramsRuns = 0;
    const stopHref = watchEffect(() => {
      void url.href;
      hrefRuns++;
    });
    const stopParams = watchEffect(() => {
      void url.searchParams.get('x');
      paramsRuns++;
    });
    url.searchParams.set('x', '2');
    await tick();
    expect([hrefRuns, paramsRuns]).toEqual([1, 1]);
    stopHref();
    stopParams();
  });

  it('does not start when it is first read after the component has gone', async () => {
    let url!: ReactiveURL;
    const Comp = defineComponent({
      setup() {
        url = new ReactiveURL('https://a.com/?x=1');
        return () => h('div', url.href);
      },
    });
    const wrapper = mount(Comp);
    await tick();
    wrapper.unmount();
    await tick();
    let runs = 0;
    const stop = watchEffect(() => {
      void url.searchParams.get('x');
      runs++;
    });
    url.searchParams.set('x', '2');
    await tick();
    url.search = '?x=3';
    await tick();
    expect(runs).toBe(1);
    stop();
  });

  it('still follows while the component lives', async () => {
    let url!: ReactiveURL;
    const Comp = defineComponent({
      setup() {
        url = new ReactiveURL('https://a.com/?x=1');
        return () => h('div', String(url.searchParams.get('x')));
      },
    });
    const wrapper = mount(Comp);
    await tick();
    url.searchParams.set('x', '2');
    await tick();
    expect(wrapper.text()).toBe('2');
    wrapper.unmount();
  });
});

describe('$effect.root (VUE-6)', () => {
  it('runs the cleanup once, however often the stop function is called', () => {
    const cleanup = vi.fn();
    const stop = effectRoot(() => cleanup);
    stop();
    stop();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it('stops its effects when the function throws', async () => {
    const source = ref(0);
    let runs = 0;
    expect(() =>
      effectRoot(() => {
        watchEffect(() => (void source.value, runs++), { flush: 'sync' });
        throw new Error('boom');
      }),
    ).toThrow('boom');
    source.value = 1;
    expect(runs).toBe(1);
  });

  it('stops its effects when the cleanup throws', () => {
    const source = ref(0);
    let runs = 0;
    const stop = effectRoot(() => {
      watchEffect(() => (void source.value, runs++), { flush: 'sync' });
      return () => {
        throw new Error('cleanup boom');
      };
    });
    expect(stop).toThrow('cleanup boom');
    source.value = 1;
    expect(runs).toBe(1);
    expect(stop).not.toThrow();
  });
});

describe('devtools in production (VUE-5.1)', () => {
  it('does nothing, and does not throw for state that is not reactive', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();
    const { devtools } = await import('../src/devtools.ts');
    expect(() => devtools({ a: 1 }, { name: 'x' })()).not.toThrow();
  });
});

describe('$state.snapshot (VUE-4, SEC-5.4)', () => {
  it('copies what toJSON gives', () => {
    const inner = reactive({ n: 1 });
    class Holder {
      inner = inner;
      toJSON() {
        return { inner: this.inner };
      }
    }
    const out = snapshot(new Holder()) as unknown as { inner: { n: number } };
    expect(isReactive(out.inner)).toBe(false);
    inner.n = 2;
    expect(out.inner.n).toBe(1);
  });

  it('gives a ref that holds itself, without a stack overflow', () => {
    const r = shallowRef<unknown>(null);
    r.value = r;
    expect(() => snapshot(r)).not.toThrow();
  });

  it('keeps a RegExp, a typed array and an ArrayBuffer', () => {
    const out = snapshot({ re: /ab+c/gi, bytes: new Uint8Array([1, 2, 3]), buffer: new ArrayBuffer(4) });
    expect(out.re).toBeInstanceOf(RegExp);
    expect(out.re.flags).toBe('gi');
    expect(out.bytes).toBeInstanceOf(Uint8Array);
    expect([...out.bytes]).toEqual([1, 2, 3]);
    expect(out.buffer).toBeInstanceOf(ArrayBuffer);
    expect(out.buffer.byteLength).toBe(4);
  });

  it('keeps an own "__proto__" key as data, and the prototype as it was', () => {
    const out = snapshot(JSON.parse('{"__proto__":{"x":1},"a":2}')) as Record<string, unknown>;
    expect(Object.keys(out).sort()).toEqual(['__proto__', 'a']);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(out.x).toBeUndefined();
  });
});
