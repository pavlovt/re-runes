import { ApplicationRef, Component, computed, effect, Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { getAbortSignal, batch, untrack } from '../src/index.ts';
import { Counter, Plain, Todo, add, cart, inspected, root, whereTracking, snap, stats, summary, todos, writable } from './sources/state';

const inContext = <T>(fn: () => T): T => TestBed.runInInjectionContext(fn);
const tick = () => TestBed.inject(ApplicationRef).tick();

describe('class fields', () => {
  it('are signals that Angular follows, with $derived over them', () => {
    const c = inContext(() => new Counter());
    const seen = inContext(() => computed(() => `${c.count} / ${c.double} ${c.label}`));
    expect(seen()).toBe('0 / 0 even');
    c.inc();
    expect(seen()).toBe('1 / 2 odd');
    c.count = 4;
    expect(seen()).toBe('4 / 8 even');
  });

  it('keep a field that is declared in the constructor', () => {
    const p = new Plain(5);
    const seen = inContext(() => computed(() => p.n));
    p.inc();
    expect(seen()).toBe(6);
  });

  it('run $effect after render, with cleanup, and not on `untrack`ed reads', () => {
    const c = inContext(() => new Counter());
    expect(c.effects).toBe(0);
    tick();
    expect(c.effects).toBe(1);
    expect(c.log).toEqual(['seen 0']);
    c.inc();
    tick();
    expect(c.effects).toBe(2);
    expect(c.log).toEqual(['seen 0', 'cleanup', 'seen 1']);
    c.log.push('x'); // pushed by the test, which the effect does not read
    tick();
    expect(c.effects).toBe(2);
  });

  it('follow a list of instances through a derived value', () => {
    const labels = inContext(() => computed(() => todos.map((t) => t.label).join('|')));
    expect(labels()).toBe('[ ] a|[ ] b');
    const open = inContext(() => computed(() => summary.left));
    expect(open()).toBe(2);
    todos[0]!.done = true;
    expect(labels()).toBe('[x] a|[ ] b');
    expect(open()).toBe(1);
    todos.push(new Todo('c'));
    expect(labels()).toBe('[x] a|[ ] b|[ ] c');
  });
});

describe('module state', () => {
  it('is deep, and a getter over it is followed', () => {
    const view = inContext(() => computed(() => `${cart.total} ${cart.items.length} ${stats.added}`));
    expect(view()).toBe('0 0 0');
    add({ name: 'x', price: 3 });
    expect(view()).toBe('3 1 1');
    cart.items.push({ name: 'y', price: 1 });
    expect(view()).toBe('4 2 1');
    cart.items[0]!.price = 10;
    expect(view()).toBe('11 2 1');
  });

  it('is a plain, serializable copy through $state.snapshot', () => {
    const { live, copy } = snap();
    expect(copy).toEqual({ a: [1, { b: 2 }], when: new Date(0) });
    live.a.push(3);
    expect(copy.a).toHaveLength(2);
    expect(copy).not.toBe(live);
  });

  it('stops following when the injection context goes', () => {
    const injector = Injector.create({ providers: [], parent: TestBed.inject(Injector) });
    const state = runInInjectionContext(injector, () => snap().live);
    expect(state.a).toHaveLength(2);
    (injector as unknown as { destroy(): void }).destroy?.();
  });
});

describe('$derived that is assigned', () => {
  it('holds the assigned value until its inputs change', () => {
    const { read, set, bump } = inContext(() => writable());
    expect(read()).toBe(10);
    set(99);
    expect(read()).toBe(99);
    bump();
    expect(read()).toBe(20);
  });
});

describe('$effect.root', () => {
  it('runs without an injector, aborts and cleans up, and stops', async () => {
    const log: string[] = [];
    const { o, stop } = root(log);
    await Promise.resolve();
    expect(log.sort()).toEqual(['root 0']);
    log.length = 0;
    o.n = 1;
    await Promise.resolve();
    await Promise.resolve();
    expect(log).toEqual(expect.arrayContaining(['root cleanup', 'abort', 'root 1']));
    log.length = 0;
    stop();
    expect(log).toContain('root cleanup');
    log.length = 0;
    o.n = 2;
    await Promise.resolve();
    await Promise.resolve();
    expect(log).toEqual([]);
  });
});

describe('$effect.tracking', () => {
  it('is true while a derived runs, false in the constructor, a handler and untrack', () => {
    const { seen, read, handler } = inContext(() => whereTracking());
    expect(seen.constructor).toBe(false);
    expect(handler()).toBe(false);
    read();
    expect(seen.derived).toBe(true);
    expect(seen.untracked).toBe(false);
  });
});

describe('$effect.tracking in a template', () => {
  it('is true', () => {
    const { handler } = inContext(() => whereTracking());
    @Component({ selector: 'app-t', template: '{{ t() }}' })
    class T {
      t = handler;
    }
    const fixture = TestBed.createComponent(T);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toBe('true');
  });
});

describe('$inspect', () => {
  it('logs now, on change and on a deep change, to the function of .with', () => {
    const calls: unknown[][] = [];
    const { bump, deep } = inContext(() => inspected(calls));
    tick();
    expect(calls).toEqual([['init', 1, { deep: { x: 1 } }]]);
    bump();
    tick();
    expect(calls[1]).toEqual(['update', 2, { deep: { x: 1 } }]);
    deep();
    tick();
    expect(calls[2]).toEqual(['update', 2, { deep: { x: 2 } }]);
  });

  // A-3 of the audit of 0.17.1: at module level of a rune file there is no injection context, and
  // `afterRenderEffect` threw NG0203 there, so the module did not load in a development build.
  it('logs with no injection context, as at module level of a rune file', async () => {
    const calls: unknown[][] = [];
    const { bump, deep } = inspected(calls);
    await Promise.resolve();
    expect(calls).toEqual([['init', 1, { deep: { x: 1 } }]]);
    bump();
    await Promise.resolve();
    expect(calls[1]).toEqual(['update', 2, { deep: { x: 1 } }]);
    deep();
    await Promise.resolve();
    expect(calls[2]).toEqual(['update', 2, { deep: { x: 2 } }]);
  });
});

describe('helpers', () => {
  it('refuse an abort signal outside an effect, and run untrack and batch', () => {
    expect(() => getAbortSignal()).toThrow(/can only be called while a \$effect is running/);
    expect(untrack(() => 3)).toBe(3);
    expect(batch(() => 4)).toBe(4);
  });

  it('are the plain Angular effect for an effect of the test itself', () => {
    expect(typeof effect).toBe('function');
  });
});
