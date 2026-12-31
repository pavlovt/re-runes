// `follow`: a function that runs while something reads the resource, and says when its answers are old.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { effect, signal } from '../src/graph';
import { bindResource, resource, type Resource, type ResourceOptions } from '../src/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A list that a client keeps, which tells its followers when it is old. */
function list(options: ResourceOptions<number> = {}) {
  const followers = new Set<Resource<number>>();
  let started = 0;
  let stopped = 0;
  let asked = 0;
  const todos = resource(async () => ++asked, {
    follow: (followed) => {
      started++;
      followers.add(followed);
      return () => {
        stopped++;
        followers.delete(followed);
      };
    },
    ...options,
  });
  const read = () => effect(() => void [todos.current, todos.loading, todos.error]);
  return {
    todos,
    read,
    followers,
    counts: () => ({ started, stopped, asked }),
  };
}

beforeEach(() => vi.stubGlobal('document', {}));
afterEach(() => vi.unstubAllGlobals());

describe('follow', () => {
  test('starts with the first reader and is given the resource', async () => {
    const { todos, read, followers, counts } = list();
    expect(counts().started).toBe(0);
    const stop = read();
    expect(counts().started).toBe(1);
    await settle();
    expect(todos.current).toBe(1);
    // What it is given is the resource: its answers are marked old, and it asks again.
    const [followed] = [...followers];
    void followed!.invalidate();
    await settle();
    expect(todos.current).toBe(2);
    followed!.set(7);
    expect(todos.current).toBe(7);
    stop();
  });

  test('ends a microtask after the last reader, and starts again with the next', async () => {
    const { read, counts } = list();
    const stop = read();
    const other = read();
    expect(counts()).toMatchObject({ started: 1, stopped: 0 });
    stop();
    await settle();
    expect(counts()).toMatchObject({ started: 1, stopped: 0 });
    other();
    expect(counts().stopped).toBe(0);
    await settle();
    expect(counts()).toMatchObject({ started: 1, stopped: 1 });
    const again = read();
    expect(counts().started).toBe(2);
    again();
    await settle();
    expect(counts()).toMatchObject({ started: 2, stopped: 2 });
  });

  test('a reader that comes in the task in which the last one went keeps it: one subscription', async () => {
    const { read, counts } = list();
    const stop = read();
    stop();
    const next = read();
    await settle();
    expect(counts()).toMatchObject({ started: 1, stopped: 0 });
    next();
    await settle();
    expect(counts()).toMatchObject({ started: 1, stopped: 1 });
  });

  test('runs while `when` gives false, and what it marks old is asked for when it holds', async () => {
    const page = signal('cart');
    const { todos, read, followers, counts } = list({ when: () => page.get() === 'cart', staleTime: Infinity });
    const stop = read();
    await settle();
    expect(todos.current).toBe(1);
    page.set('home');
    expect(counts()).toMatchObject({ started: 1, stopped: 0 });
    void [...followers][0]!.invalidate();
    await settle();
    expect(counts().asked).toBe(1);
    page.set('cart');
    await settle();
    expect(todos.current).toBe(2);
    stop();
  });

  test('an `invalidate()` as it starts has the answer asked for again: what was missed while nobody read', async () => {
    let asked = 0;
    let missed = false;
    const todos = resource(async () => ++asked, {
      staleTime: Infinity,
      // As a client with a cache does: it was not listening, so it looks whether something was dropped.
      follow: (made) => {
        if (missed) void made.invalidate();
      },
    });
    let stop = effect(() => void todos.current);
    await settle();
    expect(todos.current).toBe(1);
    stop();
    await settle();

    missed = true;
    stop = effect(() => void todos.current);
    await settle();
    expect([asked, todos.current]).toEqual([2, 2]);
    stop();
  });

  test('is not ended by clear()', async () => {
    const { todos, read, counts } = list();
    const stop = read();
    await settle();
    todos.clear();
    await settle();
    expect(counts()).toMatchObject({ started: 1, stopped: 0 });
    stop();
  });

  test('never runs on a server', async () => {
    vi.unstubAllGlobals();
    const { todos, counts } = list();
    const stop = effect(() => void todos.current);
    expect(await todos.load()).toBe(1);
    expect(counts().started).toBe(0);
    stop();
  });

  test('one that throws is reported and stops nothing', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    const todos = resource(async () => 'answer', {
      name: 'todos',
      follow: () => {
        throw new Error('no socket');
      },
    });
    const stop = effect(() => void todos.current);
    await settle();
    expect(todos.current).toBe('answer');
    expect(said).toHaveBeenCalledTimes(1);
    expect(String(said.mock.calls[0]![0])).toContain('the follow option of todos');
    stop();
    await settle();

    // What it returned throws when it ends.
    const other = resource(async () => 'answer', {
      follow: () => () => {
        throw new Error('already closed');
      },
    });
    const end = effect(() => void other.current);
    await settle();
    end();
    await settle();
    expect(said).toHaveBeenCalledTimes(2);
    expect(other.current).toBe('answer');
    said.mockRestore();
  });

  test('one that returns nothing is fine', async () => {
    let ran = 0;
    const todos = resource(async () => 1, { follow: () => void ran++ });
    const stop = effect(() => void todos.current);
    stop();
    await settle();
    expect(ran).toBe(1);
  });
});

// D-52 (Docmost): the pointer enters a tab, which calls `load()`, and the click shows the list.
describe('a load() with no reader', () => {
  /** What a client with a cache does: it counts the drops, and looks at the count as it starts to listen. */
  function client() {
    let drops = 0;
    let seen = 0;
    let sent = 0;
    const listeners = new Set<() => void>();
    let answers: (() => void)[] = [];
    const resourceOf = bindResource<string>({
      send: () => {
        const number = ++sent;
        return new Promise((resolve) => answers.push(() => resolve(number)));
      },
      follow(old) {
        const hear = () => {
          seen = drops;
          old();
        };
        if (drops !== seen) hear();
        listeners.add(hear);
        return () => void listeners.delete(hear);
      },
    });
    const todos = resourceOf<number>(() => '/todos', { staleTime: Infinity });
    return {
      todos,
      listeners,
      sent: () => sent,
      read: () => effect(() => void [todos.current, todos.loading]),
      drop: () => {
        drops++;
        for (const hear of [...listeners]) hear();
      },
      answer: async () => {
        for (const give of answers) give();
        answers = [];
        await settle();
      },
    };
  }

  /** The list was read and left, and has an answer. */
  async function left() {
    const one = client();
    const stop = one.read();
    await one.answer();
    stop();
    await settle();
    expect([one.sent(), one.todos.current, one.listeners.size]).toEqual([1, 1, 0]);
    return one;
  }

  test('after a drop: the reader that comes while it runs joins it', async () => {
    const { todos, read, drop, sent, answer, listeners } = await left();
    drop();
    const loaded = todos.load();
    const stop = read();
    await answer();
    expect([sent(), todos.current, await loaded]).toEqual([2, 2, 2]);
    expect(listeners.size).toBe(1);
    stop();
    await settle();
    expect(listeners.size).toBe(0);
  });

  test('after a drop: the reader that comes after its answer finds it', async () => {
    const { todos, read, drop, sent, answer, listeners } = await left();
    drop();
    const loaded = todos.load();
    await answer();
    await loaded;
    expect(listeners.size).toBe(0);
    const stop = read();
    await settle();
    expect([sent(), todos.current]).toEqual([2, 2]);
    stop();
  });

  test('a drop while it runs still makes its answer old', async () => {
    const { todos, read, drop, sent, answer } = await left();
    const loaded = todos.load();
    drop();
    const stop = read();
    await settle();
    expect(sent()).toBe(3);
    await answer();
    expect([todos.current, await loaded]).toEqual([3, 3]);
    drop();
    await settle();
    expect(sent()).toBe(4);
    stop();
  });

  test('clear() ends its listener, also when the fetcher never settles', async () => {
    let started = 0;
    let stopped = 0;
    let settles = false;
    const todos = resource(() => (settles ? Promise.resolve(1) : new Promise<number>(() => {})), {
      follow: () => {
        started++;
        return () => void stopped++;
      },
    });
    void todos.load();
    expect([started, stopped]).toEqual([1, 0]);
    todos.clear();
    await settle();
    expect([started, stopped]).toEqual([1, 1]);

    // The next one listens again, and with a reader it goes on.
    settles = true;
    const loaded = todos.load();
    expect([started, stopped]).toEqual([2, 1]);
    const stop = effect(() => void todos.current);
    todos.clear();
    await settle();
    expect([started, stopped]).toEqual([2, 1]);
    await loaded;
    stop();
    await settle();
    expect([started, stopped]).toEqual([2, 2]);
  });

  test('a listener that calls clear() as it starts is ended, and the load goes on', async () => {
    let stopped = 0;
    const todos: Resource<number, number | undefined> = resource(async () => 1, {
      follow: (made) => {
        made.clear();
        return () => void stopped++;
      },
    });
    expect(await todos.load()).toBe(1);
    expect(stopped).toBe(1);
  });

  test('a reader that goes while it runs leaves it one listener, which ends with it', async () => {
    const { todos, read, drop, sent, answer, listeners } = await left();
    drop();
    const loaded = todos.load();
    read()();
    await settle();
    expect([sent(), listeners.size]).toEqual([2, 1]);
    await answer();
    await loaded;
    expect(listeners.size).toBe(0);
  });
});
