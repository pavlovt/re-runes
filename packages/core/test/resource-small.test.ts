// The small ones of `resource` that the ports asked for: `patch()` (C-10), `refetchInterval` (U-12), and `onError` of a
// group (M73).
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { effect, signal } from '../src/graph';
import { bindResource, pages, resource, resourceGroup, type ResourceOptions } from '../src/reactivity';

const flush = () => vi.advanceTimersByTimeAsync(0);
const stops: (() => void)[] = [];
let handlers: Map<string, Set<() => void>>;
let hidden = false;
const fire = (type: string) => [...(handlers.get(type) ?? [])].forEach((handler) => handler());

beforeEach(() => {
  vi.useFakeTimers();
  handlers = new Map();
  hidden = false;
  const target = {
    addEventListener: (type: string, fn: () => void) => void handlers.set(type, (handlers.get(type) ?? new Set()).add(fn)),
    removeEventListener: (type: string, fn: () => void) => void handlers.get(type)?.delete(fn),
  };
  vi.stubGlobal('window', target);
  vi.stubGlobal('document', {
    ...target,
    get visibilityState() {
      return hidden ? 'hidden' : 'visible';
    },
  });
});
afterEach(async () => {
  for (const stop of stops.splice(0)) stop();
  await flush();
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A resource of `id` whose answers the test gives. */
function setup<O extends ResourceOptions<string[]>>(options?: O) {
  const id = signal<string | null>('a');
  const sent: { signal: AbortSignal; answer(value: string[]): Promise<unknown>; fail(error?: unknown): Promise<unknown> }[] = [];
  const thing = resource(
    () => id.get(),
    (_, { signal: aborted }) =>
      new Promise<string[]>((resolve, reject) => {
        sent.push({
          signal: aborted,
          answer: (value) => (resolve(value), flush()),
          fail: (error = new Error('no')) => (reject(error), flush()),
        });
      }),
    options,
  );
  const read = () => {
    const stop = effect(() => void [thing.current, thing.loading]);
    stops.push(stop);
    return stop;
  };
  return { id, sent, thing, read, last: () => sent[sent.length - 1]! };
}

describe('patch()', () => {
  const push = (list: string[] | undefined) => [...(list ?? []), 'pushed'];

  test('changes what is kept, and the request goes on and replaces it', async () => {
    const { sent, thing, read } = setup();
    thing.set(['kept']);
    read();
    thing.patch(push);
    expect([thing.current, thing.loading]).toEqual([['kept', 'pushed'], true]);
    expect(sent[0]!.signal.aborted).toBe(false);
    await sent[0]!.answer(['new']);
    expect([thing.current, thing.loading]).toEqual([['new'], false]);
  });

  test('writes before the first answer, where `update()` does nothing', async () => {
    const { sent, thing, read } = setup();
    read();
    thing.update(push);
    expect(thing.current).toBeUndefined();
    thing.patch(push);
    expect([thing.current, thing.loading]).toEqual([['pushed'], true]);
    await sent[0]!.answer(['new']);
    expect(thing.current).toEqual(['new']);
  });

  test('stays when the request fails, with the error', async () => {
    const { sent, thing, read } = setup();
    read();
    thing.patch(push);
    await sent[0]!.fail();
    expect([thing.current, thing.error]).toEqual([['pushed'], new Error('no')]);
  });

  test('is no answer: the next reader asks, and it is not sent to the browser', () => {
    const { sent, thing, read } = setup({ staleTime: Infinity });
    thing.patch(push);
    expect(sent).toHaveLength(0);
    expect([thing.current, thing.loading, thing.dehydrate()]).toEqual([['pushed'], true, undefined]);
    read();
    expect(sent).toHaveLength(1);
  });

  test('with `for` writes the value that it names', () => {
    const { id, thing } = setup();
    thing.patch(push, { for: 'b' });
    expect(thing.current).toBeUndefined();
    id.set('b');
    expect(thing.current).toEqual(['pushed']);
  });

  test('is given `initial` and not what `keepPrevious` shows, and is then no data of the value before', async () => {
    const { id, sent, thing, read } = setup({ keepPrevious: true });
    read();
    await sent[0]!.answer(['of a']);
    id.set('b');
    expect(thing.previous).toBe(true);
    thing.patch(push);
    expect([thing.current, thing.previous]).toEqual([['pushed'], false]);
    const first = setup({ initial: ['first'] });
    first.id.set('b');
    first.thing.patch((list) => [...list!, 'pushed']);
    expect(first.thing.current).toEqual(['first', 'pushed']);
  });

  test('writes nothing for an idle source', () => {
    const { id, thing } = setup();
    id.set(null);
    const fn = vi.fn(push);
    thing.patch(fn);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('refetchInterval', () => {
  test('asks again while something reads it, with one timer for all readers', async () => {
    const { sent, read, last } = setup({ refetchInterval: 1000, staleTime: Infinity });
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toHaveLength(0);
    const both = [read(), read()];
    await last().answer(['1']);
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(2);
    await last().answer(['2']);
    both[0]!();
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(3);
    await last().answer(['3']);
    both[1]!();
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toHaveLength(3);
  });

  test('waits for a request that is slower than the interval', async () => {
    const { sent, read, last } = setup({ refetchInterval: 1000 });
    read();
    await vi.advanceTimersByTimeAsync(3500);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.signal.aborted).toBe(false);
    await last().answer(['1']);
    await vi.advanceTimersByTimeAsync(500);
    expect(sent).toHaveLength(2);
  });

  test('goes on after a failure', async () => {
    const { sent, thing, read, last } = setup({ refetchInterval: 1000 });
    read();
    await last().fail();
    await vi.advanceTimersByTimeAsync(1000);
    await last().answer(['2']);
    expect([sent.length, thing.error, thing.current]).toEqual([2, undefined, ['2']]);
  });

  test('not in a hidden tab, and once when that is shown again', async () => {
    const { sent, read, last } = setup({ refetchInterval: 1000, staleTime: Infinity });
    read();
    await last().answer(['1']);
    hidden = true;
    fire('visibilitychange');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sent).toHaveLength(1);
    hidden = false;
    fire('visibilitychange');
    expect(sent).toHaveLength(2);
    await last().answer(['2']);
    // Hidden for less than the interval: nothing was missed.
    hidden = true;
    fire('visibilitychange');
    hidden = false;
    fire('visibilitychange');
    expect(sent).toHaveLength(2);
  });

  test('not while `when` gives `false` or the source is idle', async () => {
    const on = signal(false);
    const off = setup({ refetchInterval: 1000, when: () => on.get() });
    off.read();
    await vi.advanceTimersByTimeAsync(5000);
    expect(off.sent).toHaveLength(0);
    const idle = setup({ refetchInterval: 1000 });
    idle.id.set(null);
    idle.read();
    await vi.advanceTimersByTimeAsync(5000);
    expect(idle.sent).toHaveLength(0);
  });

  test.each([0, -1, NaN, Infinity, 2 ** 31])('%s is none', async (refetchInterval) => {
    const { sent, read, last } = setup({ refetchInterval });
    read();
    await last().answer(['1']);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toHaveLength(1);
  });

  test('of a resource of a client', async () => {
    const send = vi.fn(async (call: string) => call);
    const bound = bindResource<string>({ send })(() => '/jobs', { refetchInterval: 1000 });
    stops.push(effect(() => void bound.current));
    await vi.advanceTimersByTimeAsync(2000);
    expect(send).toHaveBeenCalledTimes(3);
  });
});

describe('onError of a group', () => {
  const heard = vi.fn();
  beforeEach(() => heard.mockReset());
  const group = () => resourceGroup('app', { onError: heard });

  test('hears each request that failed, with the name, after `error` is set', async () => {
    const { thing, read, last } = setup({ name: 'todos', groups: [group()] });
    let error: unknown;
    heard.mockImplementation(() => void (error = thing.error));
    read();
    await last().fail();
    expect(heard.mock.calls).toEqual([[new Error('no'), 'todos']]);
    expect(error).toEqual(new Error('no'));
    void thing.refetch();
    await last().fail();
    expect(heard).toHaveBeenCalledTimes(2);
    void thing.refetch();
    await last().answer([]);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  test('not what was replaced, given up or cleared', async () => {
    const { id, sent, thing, read } = setup({ groups: [group()] });
    const stop = read();
    id.set('b');
    thing.clear();
    stop();
    await flush();
    for (const one of sent) await one.fail();
    expect(heard).not.toHaveBeenCalled();
  });

  test('a source that throws, and a rejection with `undefined`, as `error` has them', async () => {
    const broken = resource(
      (): string => {
        throw new Error('source');
      },
      async () => 1,
      { groups: [group()], name: 'broken' },
    );
    await broken.load();
    expect(heard.mock.calls).toEqual([[new Error('source'), 'broken']]);
    const { thing, read, last } = setup({ groups: [group()] });
    read();
    await last().fail(null);
    expect(heard).toHaveBeenLastCalledWith(null, 'resource');
    expect(thing.error).toBeNull();
  });

  test('a failed page of a list, and a failed `load()` that also rejects', async () => {
    const list = pages(() => 'a', () => Promise.reject(new Error('page')), { next: () => 1, groups: [group()], name: 'list' });
    await expect(list.load({ throw: true })).rejects.toThrow('page');
    expect(heard.mock.calls).toEqual([[new Error('page'), 'list']]);
  });

  test('one that throws is reported, and the others and the resource go on', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bad = resourceGroup('bad', {
      onError: () => {
        throw new Error('handler');
      },
    });
    const { thing, read, last } = setup({ groups: [bad, group()] });
    read();
    await last().fail();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith('re-runes: onError of the group "bad" threw.', new Error('handler'));
    expect(thing.loading).toBe(false);
  });

  test('reads nothing for who waits, and may write', async () => {
    const count = signal(0);
    const { read, last } = setup({ groups: [resourceGroup('app', { onError: () => count.set(count.get() + 1) })] });
    read();
    await last().fail();
    expect(count.get()).toBe(1);
  });

  test('not on a server', async () => {
    vi.stubGlobal('document', undefined);
    const { thing, last } = setup({ groups: [group()] });
    const asked = thing.load();
    await last().fail();
    expect(await asked).toBeUndefined();
    expect(heard).not.toHaveBeenCalled();
  });

  test('nothing holds the handler once the group and its resources have gone', async () => {
    vi.useRealTimers();
    setFlagsFromString('--expose-gc');
    const gc = runInNewContext('gc') as () => void;
    const ref = (() => {
      const onError = () => {};
      resource(async () => 1, { groups: [resourceGroup('gone', { onError })] });
      return new WeakRef(onError);
    })();
    await new Promise((resolve) => setTimeout(resolve, 10));
    gc();
    expect(ref.deref()).toBeUndefined();
    vi.useFakeTimers();
  });
});
