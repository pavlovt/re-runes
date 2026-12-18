import { createApp, defineComponent, h, nextTick } from 'vue';
import { tracking } from '../src/internal.ts';
import { describe, expect, it } from 'vitest';
import { effects, inspected, snap, whereTracking, writable } from './sources/runtime.rune';
import { getAbortSignal, batch, untrack } from '../src/index.ts';

describe('effects', () => {
  it('runs $effect after, $effect.pre before, with cleanup and an abort signal', async () => {
    const log: string[] = [];
    const stop = effects(log);
    await nextTick();
    expect(log.sort()).toEqual(['post 0', 'pre 0', 'untracked 0 0'].sort());
    log.length = 0;
    (globalThis as any).__other();
    await nextTick();
    expect(log).toEqual([]); // untrack: no rerun
    (globalThis as any).__bump();
    await nextTick();
    expect(log).toContain('cleanup');
    expect(log).toContain('abort');
    expect(log).toContain('post 2');
    expect(log).toContain('pre 1');
    expect(log).toContain('untracked 1 1');
    log.length = 0;
    stop();
    await nextTick();
    expect(log).toContain('cleanup');
    log.length = 0;
    (globalThis as any).__bump();
    await nextTick();
    expect(log).toEqual([]);
  });

  it('refuses an abort signal outside an effect', () => {
    expect(() => getAbortSignal()).toThrow(/can only be called while a \$effect is running/);
  });

  it('has untrack and batch that run the function', () => {
    expect(untrack(() => 3)).toBe(3);
    expect(batch(() => 4)).toBe(4);
  });
});

describe('$derived that is assigned', () => {
  it('holds the assigned value until its inputs change', () => {
    const { read, set, bump } = writable();
    expect(read()).toBe(10);
    set(99);
    expect(read()).toBe(99);
    bump();
    expect(read()).toBe(20);
  });
});

describe('$state.snapshot', () => {
  it('is a plain copy', () => {
    const { live, copy } = snap();
    expect(copy).toEqual({ a: [1, { b: 2 }], when: new Date(0) });
    expect(copy).not.toBe(live);
    live.a.push(3);
    expect(copy.a).toHaveLength(2);
    expect(copy.when).not.toBe(live.when);
  });
});

describe('$inspect', () => {
  it('logs now, on change and on a deep change, to the function of .with', async () => {
    const calls: unknown[][] = [];
    const { bump, deep } = inspected(calls);
    await nextTick();
    expect(calls).toEqual([['init', 1, { deep: { x: 1 } }]]);
    bump();
    await nextTick();
    expect(calls[1]).toEqual(['update', 2, { deep: { x: 1 } }]);
    deep();
    await nextTick();
    expect(calls[2]).toEqual(['update', 2, { deep: { x: 2 } }]);
  });
});

describe('$effect.tracking', () => {
  it('is true while a derived or an effect runs, false in setup and inside untrack', async () => {
    const { seen, read, stop } = whereTracking();
    expect(seen['setup']).toBe(false);
    read();
    expect(seen['derived']).toBe(true);
    expect(seen['untracked']).toBe(false);
    await nextTick();
    expect(seen['effect']).toBe(true);
    stop();
  });

  it('is true while a component renders, and false in an event handler', () => {
    const el = document.createElement('div');
    let handler = false;
    createApp(defineComponent({ render: () => h('button', { onClick: () => (handler = tracking()) }, String(tracking())) })).mount(el);
    expect(el.textContent).toBe('true');
    el.querySelector('button')!.click();
    expect(handler).toBe(false);
  });
});
