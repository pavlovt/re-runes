// `bindResource(client)`: a resource whose source gives the call, with no fetcher.
import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { effect, signal } from '../src/graph';
import { setHydrating } from '../src/hydration';
import { bindPages, bindResource, type Resource, type ResourceClient } from '../src/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

interface Todo {
  id: number;
  title: string;
}
type Call = string | { url: string; query?: Record<string, string | boolean> };

/** A client that answers with the call it was sent, and can say that its answers are old. */
function client() {
  const sent: { call: Call; signal: AbortSignal }[] = [];
  const followers = new Set<{ old: () => void; shown: () => Call | undefined }>();
  const made: ResourceClient<Call> = {
    async send(call, { signal }) {
      sent.push({ call, signal });
      return { call, n: sent.length };
    },
    follow(old, shown) {
      const one = { old, shown };
      followers.add(one);
      return () => followers.delete(one);
    },
  };
  return { made, sent, followers };
}

beforeEach(() => vi.stubGlobal('document', {}));
afterEach(() => vi.unstubAllGlobals());

describe('bindResource', () => {
  test('the source gives the call, which the client sends with the signal', async () => {
    const { made, sent } = client();
    const resource = bindResource(made);
    const done = signal(false);
    const todos = resource<{ n: number }>(() => ({ url: '/todos', query: { done: done.get() } }));
    const stop = effect(() => void todos.current);
    await settle();
    expect(sent[0]!.call).toEqual({ url: '/todos', query: { done: false } });
    expect(sent[0]!.signal).toBeInstanceOf(AbortSignal);
    expect(todos.current).toMatchObject({ n: 1 });

    // The call is the key: another one is another request, and the first is kept.
    done.set(true);
    await settle();
    expect(sent[1]!.call).toEqual({ url: '/todos', query: { done: true } });
    done.set(false);
    expect(todos.current).toMatchObject({ n: 1 });
    stop();
  });

  test('a source that is idle sends nothing', async () => {
    const { made, sent } = client();
    const id = signal<number | undefined>(undefined);
    const todo = bindResource(made)(() => (id.get() === undefined ? null : `/todos/${id.get()}`));
    const stop = effect(() => void todo.current);
    await settle();
    expect([sent.length, todo.loading]).toEqual([0, false]);
    id.set(7);
    await settle();
    expect(sent[0]!.call).toBe('/todos/7');
    stop();
  });

  test('it is a resource: the options, `set`, `for` and `refetch` are those of one', async () => {
    const { made, sent } = client();
    const page = signal(1);
    const list = bindResource(made)<string>(() => `/list/${page.get()}`, { initial: 'none', keepPrevious: true });
    expect(list.current).toBe('none');
    const stop = effect(() => void list.current);
    await settle();
    list.set('written', { for: '/list/2' });
    page.set(2);
    expect(list.current).toBe('written');
    await list.refetch();
    expect(sent.at(-1)!.call).toBe('/list/2');
    stop();
  });

  test('the client is told while the resource is read, and what it calls old is asked for again', async () => {
    const { made, sent, followers } = client();
    const done = signal(false);
    const todos = bindResource(made)<{ n: number }>(() => ({ url: '/todos', query: { done: done.get() } }), {
      staleTime: Infinity,
    });
    expect(followers.size).toBe(0);
    const stop = effect(() => void todos.current);
    await settle();
    const [follower] = [...followers];
    // The call that is shown now, for a client that drops by path or by tag.
    expect(follower!.shown()).toEqual({ url: '/todos', query: { done: false } });
    done.set(true);
    await settle();
    expect(follower!.shown()).toEqual({ url: '/todos', query: { done: true } });

    follower!.old();
    await settle();
    expect(sent).toHaveLength(3);
    expect(todos.current).toMatchObject({ n: 3 });
    // Every kept answer is old, also that of the other call.
    done.set(false);
    await settle();
    expect(sent).toHaveLength(4);

    stop();
    await settle();
    expect(followers.size).toBe(0);
  });

  test('`shown` gives nothing for a source that is idle', async () => {
    const { made, followers } = client();
    const on = signal(false);
    const todos = bindResource(made)(() => on.get() && '/todos');
    const stop = effect(() => void todos.current);
    expect([...followers][0]!.shown()).toBeUndefined();
    on.set(true);
    expect([...followers][0]!.shown()).toBe('/todos');
    stop();
  });

  test('a `follow` of the options runs beside that of the client, and both end', async () => {
    const { made, followers } = client();
    let own = 0;
    const todos = bindResource(made)(() => '/todos', {
      follow: () => {
        own++;
        return () => void own--;
      },
    });
    const stop = effect(() => void todos.current);
    expect([own, followers.size]).toEqual([1, 1]);
    stop();
    await settle();
    expect([own, followers.size]).toEqual([0, 0]);
  });

  test('a client whose `follow` throws leaves no `follow` of the options behind', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    let own = 0;
    const todos = bindResource({
      send: async () => 'answer',
      follow: () => {
        throw new Error('no cache');
      },
    })(() => '/todos', {
      follow: () => {
        own++;
        return () => void own--;
      },
    });
    const stop = effect(() => void todos.current);
    await settle();
    expect([own, todos.current, said.mock.calls.length]).toEqual([0, 'answer', 1]);
    stop();
    said.mockRestore();
  });

  test('a client with no `follow` and options with none: nothing follows', async () => {
    const todos = bindResource({ send: async (call: string) => call })(() => '/todos');
    const stop = effect(() => void todos.current);
    await settle();
    expect(todos.current).toBe('/todos');
    stop();
  });

  test('the name of the resource is that of its source, for its messages', () => {
    const { made } = client();
    expect(() =>
      bindResource(made)(function basket() {
        return { url: '/x', at: new Map() } as never;
      }),
    ).toThrow(/the source of basket gave/);
  });

  test('on a server `load()` sends the call, and the client is not asked to follow', async () => {
    vi.unstubAllGlobals();
    const { made, sent, followers } = client();
    const todos = bindResource(made)<{ n: number }>(() => '/todos');
    expect(await todos.load()).toMatchObject({ n: 1 });
    expect([sent[0]!.call, followers.size]).toEqual(['/todos', 0]);
    // What it loaded goes to the page, by the call.
    expect(JSON.stringify(todos.dehydrate())).toContain('/todos');
  });

  test('a call that is not plain data is refused where the source gives it', () => {
    const { made } = client();
    expect(() => bindResource(made)(() => ({ url: '/todos', query: new URLSearchParams('a=1') }) as never)).toThrow(
      /cannot be turned into JSON/,
    );
  });

  test('the types: named, carried by the call, or that of `initial`', () => {
    const resource = bindResource(client().made);
    expectTypeOf(resource<Todo[]>(() => '/todos')).toEqualTypeOf<Resource<Todo[], Todo[] | undefined, Call>>();
    expectTypeOf(resource<Todo[]>(() => '/todos', { initial: [] }).current).toEqualTypeOf<Todo[]>();
    expectTypeOf(resource(() => '/todos').current).toEqualTypeOf<unknown>();
    expectTypeOf(resource(() => '/todos', { initial: 0 }).current).toEqualTypeOf<number>();
    // A named type is the answer's, also one that could be a call: `string` here.
    expectTypeOf(resource<string>(() => '/text').current).toEqualTypeOf<string | undefined>();
    expectTypeOf(resource<string>(() => '/text', { initial: '' }).current).toEqualTypeOf<string>();
    // With options and no `initial`, the answer may still be missing.
    expectTypeOf(resource(() => '/todos', { staleTime: 5 }).current).toEqualTypeOf<unknown>();
    // `for` takes what the source gives.
    const one = resource((): { url: string; query: { done: boolean } } | null => null);
    one.set(1, { for: { url: '/todos', query: { done: true } } });
    // @ts-expect-error: not a call of this source
    one.set(1, { for: '/todos' });
    // @ts-expect-error: not a call of this client
    resource(() => 7);
    // @ts-expect-error: a source is a function
    resource('/todos');

    // A call that a typed client made carries the type of its answer.
    interface Described<T> {
      url: string;
      '~data'?: T;
    }
    const typed = bindResource({ send: async (call: { url: string }) => call.url });
    const describe = (): Described<Todo[]> => ({ url: '/todos' });
    expectTypeOf(typed(() => describe()).current).toEqualTypeOf<Todo[] | undefined>();
    expectTypeOf(typed(() => describe(), { staleTime: 5 }).current).toEqualTypeOf<Todo[] | undefined>();
    expectTypeOf(typed(() => (Math.random() ? null : describe()), { initial: [] }).current).toEqualTypeOf<Todo[]>();
  });
});

// U-22: what a client dropped while nobody read was settled for the first reader, until `follow` ran.
describe('isOld', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => void vi.useRealTimers());

  /** A client that drops by call, and says so only when it is asked. */
  function dropping() {
    const { made, sent } = client();
    const drops = new Map<Call, number>();
    const isOld = vi.fn((call: Call, at: number) => (drops.get(call) ?? 0) >= at);
    const drop = (call: Call) => {
      vi.setSystemTime(Date.now() + 10);
      drops.set(call, Date.now());
      vi.setSystemTime(Date.now() + 10);
    };
    return { resource: bindResource({ send: made.send, isOld }), sent, drop, isOld };
  }

  test('is asked of each call that is kept: with no reader, by a first reader, and when the source comes back', async () => {
    const { resource, sent, drop } = dropping();
    const path = signal('/a');
    const shown = resource<{ n: number }>(() => path.get(), { staleTime: Infinity });
    let stop = effect(() => void shown.current);
    await settle();
    path.set('/b');
    await settle();
    stop();
    await settle();
    expect(shown.loading).toBe(false);

    drop('/a');
    expect(shown.loading).toBe(false);
    path.set('/a');
    expect([shown.loading, shown.current!.n]).toEqual([true, 1]);
    // Looking asks for nothing.
    expect(sent).toHaveLength(2);
    path.set('/b');
    stop = effect(() => void shown.current);
    await settle();
    expect(sent).toHaveLength(2);
    path.set('/a');
    expect(shown.loading).toBe(true);
    await settle();
    expect([shown.loading, shown.current!.n]).toEqual([false, 3]);
    stop();
  });

  test('`at` is when the answer was asked for: a drop while the request ran makes it old', async () => {
    let answer!: (value: string) => void;
    let dropped = 0;
    const shown = bindResource({
      send: () => new Promise((resolve) => (answer = resolve)),
      isOld: (_, at) => dropped >= at,
    })<string>(() => '/a', { staleTime: Infinity });
    const loaded = shown.load();
    vi.setSystemTime(Date.now() + 10);
    dropped = Date.now();
    vi.setSystemTime(Date.now() + 10);
    answer('before');
    await loaded;
    expect(shown.loading).toBe(true);
    shown.set('written');
    expect(shown.loading).toBe(false);
  });

  test('an old answer stays old when the request for a new one is given up', async () => {
    let old = false;
    let pending = false;
    const shown = bindResource({
      send: () => (pending ? new Promise(() => {}) : Promise.resolve('one')),
      isOld: () => old,
    })<string>(() => '/a', { staleTime: Infinity });
    await shown.load();
    pending = old = true;
    effect(() => void shown.current)();
    await settle();
    old = false;
    expect(shown.loading).toBe(true);
  });

  test('a list of pages is as old as its first page, also after `more()`, and new when that asked for all of it', async () => {
    let dropped = 0;
    const list = bindPages({ send: async (call: string) => call, isOld: (_, at) => dropped >= at })<string>(() => '/1', {
      next: (last) => (last === '/1' ? '/2' : undefined),
      staleTime: Infinity,
    });
    const stop = effect(() => void list.current);
    await settle();
    const between = Date.now() + 10;
    vi.setSystemTime(between + 10);
    await list.more();
    stop();
    await settle();
    expect([list.current, list.loading]).toEqual([['/1', '/2'], false]);
    dropped = between;
    expect(list.loading).toBe(true);

    list.set(['/1']);
    const again = effect(() => void list.current);
    dropped = Date.now() + 10;
    vi.setSystemTime(dropped + 10);
    await list.more();
    again();
    await settle();
    expect([list.current, list.loading]).toEqual([['/1', '/2'], false]);
  });

  test('it is not asked on a server, and not for what is not kept', async () => {
    const { resource, isOld } = dropping();
    const shown = resource<unknown>(() => '/a', { staleTime: Infinity, initial: 'none' });
    expect(isOld).not.toHaveBeenCalled();
    expect(resource(() => '/b').loading).toBe(true);
    expect(isOld).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    await shown.load();
    expect(shown.loading).toBe(false);
    expect(isOld).not.toHaveBeenCalled();
  });

  test('while hydrating what the server gave is settled, and after it the drop is seen', async () => {
    const { resource, sent, drop } = dropping();
    const shown = resource<string>(() => '/a', { hydrate: { key: '"/a"', data: 'of the server' } });
    drop('/a');
    setHydrating(true);
    try {
      expect([shown.current, shown.loading]).toEqual(['of the server', false]);
    } finally {
      setHydrating(false);
    }
    expect(shown.loading).toBe(true);
    const stop = effect(() => void shown.current);
    await settle();
    expect(sent).toHaveLength(1);
    stop();
  });

  test('state that it reads is not followed, and what it throws is reported', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const state = signal(0);
    let fails = false;
    const shown = bindResource({
      send: async () => 'one',
      isOld() {
        if (fails) throw new Error('no');
        return state.get() > 5;
      },
    })<string>(() => '/a', { staleTime: Infinity });
    await shown.load();
    const seen: boolean[] = [];
    const stop = effect(() => void seen.push(shown.loading));
    state.set(1);
    expect(seen).toEqual([false]);
    stop();
    await settle();
    fails = true;
    expect(shown.loading).toBe(false);
    expect(error.mock.calls[0]![0]).toContain('isOld');
    error.mockRestore();
  });
});
