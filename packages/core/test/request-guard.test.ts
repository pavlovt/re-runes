// State made while a module body runs is module state, whenever the body first runs: a lazy
// route of Angular is first evaluated while a request renders. These tests run in Node, which
// counts as the server; each gets a fresh copy of core.
import { beforeEach, describe, expect, test, vi } from 'vitest';

beforeEach(() => vi.resetModules());

const MESSAGE = /while rendering on the server/;

/** A fresh core, in which `request.on` says that a request renders. */
async function fresh() {
  const guard = await import('../src/guard');
  const { proxy, state, field } = await import('../src/proxy');
  const { ReactiveMap } = await import('../src/reactivity');
  const { rendering, setRenderCheck } = await import('../src/render-mode');
  const request = { on: true };
  guard.setServerRenderCheck(() => request.on);
  guard.setWriteRenderCheck(() => request.on);
  setRenderCheck(() => request.on);
  class Counter {
    count = field(this, 'count', 0);
  }
  return { ...guard, proxy, state, field, ReactiveMap, rendering, request, Counter };
}

describe('state made between moduleStart and moduleEnd while a request renders', () => {
  test('is shared: a later write while rendering throws', async () => {
    const c = await fresh();
    c.moduleStart();
    const p = c.proxy({ n: 1 });
    const s = c.state(1);
    const counter = new c.Counter();
    const map = new c.ReactiveMap<string, number>();
    c.moduleEnd();
    expect(() => (p.n = 2)).toThrow(MESSAGE);
    expect(() => s.set(2)).toThrow(MESSAGE);
    expect(() => counter.count.set(1)).toThrow(MESSAGE);
    expect(() => map.set('a', 1)).toThrow(MESSAGE);
  });

  test('is request state without the markers: a write is allowed', async () => {
    const c = await fresh();
    const p = c.proxy({ n: 1 });
    const s = c.state(1);
    expect(() => (p.n = 2)).not.toThrow();
    expect(() => s.set(2)).not.toThrow();
  });

  test('may be written by the body, and so may the state of start-up, in the same body', async () => {
    const c = await fresh();
    c.request.on = false;
    const startup = c.proxy({ n: 1 });
    c.request.on = true;
    c.moduleStart();
    const own = c.proxy({ n: 1 });
    expect(() => (own.n = 2)).not.toThrow();
    expect(() => (startup.n = 2)).not.toThrow();
    c.moduleEnd();
    expect(() => (startup.n = 3)).toThrow(MESSAGE);
    expect(() => (own.n = 3)).toThrow(MESSAGE);
  });
});

describe('a body that throws', () => {
  test('counts as module code for the rest of the synchronous job, and then no more', async () => {
    const c = await fresh();
    try {
      c.moduleStart();
      throw new Error('the body fails');
    } catch {
      // The load of the module failed.
    }
    expect(c.inModule()).toBe(true);
    await Promise.resolve();
    expect(c.inModule()).toBe(false);
    // The render check is back in force.
    expect(c.rendering()).toBe(true);
  });
});

describe('a top-level await', () => {
  test('moduleResume(await moduleWait(p)) gives the value, and is not module code while it waits', async () => {
    const c = await fresh();
    c.moduleStart();
    let seen: boolean | undefined;
    const wait = Promise.resolve(42).then((v) => {
      seen = c.inModule();
      return v;
    });
    const value = c.moduleResume(await c.moduleWait(wait));
    expect(value).toBe(42);
    expect(seen).toBe(false);
    expect(c.inModule()).toBe(true);
    c.moduleEnd();
    expect(c.inModule()).toBe(false);
  });

  test('moduleWait never rejects, and moduleResume throws the error in module code', async () => {
    const c = await fresh();
    c.moduleStart();
    const settled = await c.moduleWait(Promise.reject(new Error('no')));
    expect(c.inModule()).toBe(false);
    expect(settled).toMatchObject({ ok: false });
    expect(() => c.moduleResume(settled)).toThrow('no');
    // The depth is up again where the body catches it.
    expect(c.inModule()).toBe(true);
  });

  test('takes a thenable and a plain value', async () => {
    const c = await fresh();
    expect(c.moduleResume(await c.moduleWait({ then: (resolve: (v: number) => void) => resolve(7) } as PromiseLike<number>))).toBe(7);
    expect(c.moduleResume(await c.moduleWait(8))).toBe(8);
  });

  test('state made after a caught rejection is shared', async () => {
    const c = await fresh();
    c.moduleStart();
    try {
      c.moduleResume(await c.moduleWait(Promise.reject(new Error('no'))));
    } catch {
      // The body falls back.
    }
    const p = c.proxy({ n: 1 });
    c.moduleEnd();
    expect(() => (p.n = 2)).toThrow(MESSAGE);
  });
});

describe('in development', () => {
  test('state made between the markers is shared: a write while a component renders throws', async () => {
    const c = await fresh();
    c.moduleStart();
    const p = c.proxy({ n: 1 });
    c.moduleEnd();
    // The server check is off: only the development check is on.
    c.request.on = true;
    c.setServerRenderCheck(() => false);
    expect(() => (p.n = 2)).toThrow('shared state was changed');
  });
});
