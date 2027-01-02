// D-38: `load()` aborts the request that runs and asks again, so two parts of an app that need the same data made two
// requests. `ensure()` asks only for what is not there. And `refetch()` gives the answer (C-4).
import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { effect, signal } from '../src/graph';
import { resource, type ResourceOptions } from '../src/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A resource of `id` whose answers the test gives. */
function setup(options?: ResourceOptions<string>) {
  const id = signal<string | null>('a');
  const sent: { id: string; signal: AbortSignal; answer(value?: string): Promise<void>; fail(error?: unknown): Promise<void> }[] = [];
  const thing = resource(
    () => id.get(),
    (source, { signal: aborted }) =>
      new Promise<string>((resolve, reject) => {
        const n = sent.length + 1;
        sent.push({
          id: source,
          signal: aborted,
          answer: (value = `${source}${n}`) => (resolve(value), settle()),
          fail: (error = new Error('no')) => (reject(error), settle()),
        });
      }),
    options,
  );
  const read = () => effect(() => void thing.current);
  return { id, sent, thing, read };
}

beforeEach(() => void vi.stubGlobal('document', {}));
afterEach(() => vi.unstubAllGlobals());

describe('ensure()', () => {
  test('two at once are one request, and give its answer', async () => {
    const { sent, thing } = setup();
    const both = Promise.all([thing.ensure(), thing.ensure()]);
    expect(sent).toHaveLength(1);
    await sent[0]!.answer();
    expect(await both).toEqual(['a1', 'a1']);
  });

  test('joins the request of a reader, and keeps it when the reader goes', async () => {
    const { sent, thing, read } = setup();
    const stop = read();
    const asked = thing.ensure();
    stop();
    await settle();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.signal.aborted).toBe(false);
    await sent[0]!.answer();
    expect(await asked).toBe('a1');
  });

  test('gives what is fresh with no request, also while another runs', async () => {
    const { sent, thing } = setup({ staleTime: Infinity });
    thing.set('kept');
    expect(await thing.ensure()).toBe('kept');
    expect(sent).toHaveLength(0);
    void thing.refetch();
    expect(await thing.ensure()).toBe('kept');
    expect(sent[0]!.signal.aborted).toBe(false);
  });

  test('asks for what is stale', async () => {
    const { sent, thing } = setup();
    thing.set('old');
    const asked = thing.ensure();
    await sent[0]!.answer();
    expect(await asked).toBe('a1');
  });

  test('does not join a request that `invalidate()` came after', async () => {
    const { sent, thing } = setup({ staleTime: Infinity });
    void thing.ensure();
    void thing.invalidate();
    const asked = thing.ensure();
    expect(sent).toHaveLength(2);
    expect(sent[0]!.signal.aborted).toBe(true);
    await sent[1]!.answer();
    expect(await asked).toBe('a2');
  });

  test('does not join the request of another source value', async () => {
    const { id, sent, thing } = setup();
    void thing.ensure();
    id.set('b');
    const asked = thing.ensure();
    expect(sent.map((one) => one.id)).toEqual(['a', 'b']);
    await sent[1]!.answer();
    expect(await asked).toBe('b2');
  });

  test('a failure: `undefined`, or with `throw` the error, and the next one asks again', async () => {
    const { sent, thing } = setup();
    const quiet = thing.ensure();
    const loud = thing.ensure({ throw: true }).catch((error: Error) => error.message);
    await sent[0]!.fail();
    expect([await quiet, await loud]).toEqual([undefined, 'no']);
    void thing.ensure();
    expect(sent).toHaveLength(2);
  });

  test('a fresh answer after a refetch of it failed is given', async () => {
    const { sent, thing } = setup({ staleTime: Infinity });
    thing.set('kept');
    void thing.refetch();
    await sent[0]!.fail();
    expect(await thing.ensure({ throw: true })).toBe('kept');
  });

  test('an idle source, `when` and a `clear()` are as for `load()`', async () => {
    const { id, sent, thing } = setup();
    const asked = thing.ensure({ throw: true }).catch((error: Error) => error.name);
    thing.clear();
    await sent[0]!.answer();
    expect(await asked).toBe('AbortError');
    id.set(null);
    expect(await thing.ensure()).toBeUndefined();
    expect(sent).toHaveLength(1);
    const off = setup({ when: () => false });
    expect(await off.thing.ensure()).toBeUndefined();
    expect(off.sent).toHaveLength(0);
  });

  test('what hydration gave is fresh, and stays so for the first reader', async () => {
    const { sent, thing, read } = setup({ hydrate: { key: '"a"', data: 'server' } });
    expect(await thing.ensure()).toBe('server');
    read();
    expect(sent).toHaveLength(0);
  });
});

describe('on a server', () => {
  test('ensure() fetches, and what it gave shows; refetch() gives nothing', async () => {
    vi.stubGlobal('document', undefined);
    const { sent, thing } = setup();
    const both = Promise.all([thing.ensure(), thing.ensure()]);
    await sent[0]!.answer();
    expect(await both).toEqual(['a1', 'a1']);
    expect(sent).toHaveLength(1);
    expect(thing.current).toBe('a1');
    expect(thing.dehydrate()).toEqual({ key: '"a"', data: 'a1' });
    expect(await thing.refetch()).toBeUndefined();
  });
});

describe('refetch() gives the answer', () => {
  test('of its request', async () => {
    const { sent, thing, read } = setup();
    read();
    const asked = thing.refetch();
    expectTypeOf(asked).toEqualTypeOf<Promise<string | undefined>>();
    await sent[1]!.answer();
    expect(await asked).toBe('a2');
  });

  test('not one that was kept, or written for a source value with no request', async () => {
    const id = signal('a');
    const on = signal(true);
    const thing = resource(() => id.get(), () => new Promise<string>(() => {}), { when: () => on.get(), staleTime: Infinity });
    thing.set('kept b', { for: 'b' });
    thing.set('a');
    on.set(false);
    id.set('b');
    expect(await thing.refetch()).toBeUndefined();
    on.set(true);
    id.set('a');
    const stop = effect(() => void thing.current);
    id.set('b');
    const asked = thing.refetch();
    stop();
    expect(await asked).toBeUndefined();
  });

  test('of the request that replaced it', async () => {
    const { id, sent, thing, read } = setup();
    read();
    const asked = thing.refetch();
    id.set('b');
    await sent[2]!.answer();
    expect(await asked).toBe('b3');
  });

  test('not the one before, when it failed, was given up or was cleared', async () => {
    const { sent, thing, read } = setup({ staleTime: Infinity });
    thing.set('before');
    const failed = thing.refetch();
    await sent[0]!.fail();
    expect(await failed).toBeUndefined();
    const stop = read();
    const left = thing.refetch();
    stop();
    await settle();
    expect(await left).toBeUndefined();
    const cleared = thing.refetch();
    thing.clear();
    expect(await cleared).toBeUndefined();
    expect(thing.current).toBeUndefined();
  });
});
