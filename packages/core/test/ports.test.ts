// @vitest-environment jsdom
// Open bugs found in the ports of Chartbrew (C-n) and Docmost (D-n) to re-runes. `test.fails` says what should
// happen: when one is fixed its test turns red, and the `.fails` goes.
import { beforeEach, describe, expect, test } from 'vitest';
import { effect } from '../src/graph';
import { proxy } from '../src/proxy';
import { persisted, resource, type ResourceContext } from '../src/reactivity';

// Node 26 has its own localStorage global, which hides jsdom's.
declare const jsdom: { window: Window };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: jsdom.window.localStorage });

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(() => localStorage.clear());

// C-13: the request is aborted when the last reader goes, as documented, and `load()` then resolves as if there
// was an answer: with `undefined`, or with `initial`, which looks like an empty list from the server.
describe('C-13: load({ throw: true }) whose last reader leaves gives the answer or rejects', () => {
  async function outcome(leave: boolean, initial?: string[]) {
    const data = resource(
      ({ signal }: ResourceContext) =>
        new Promise<string[]>((resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason));
          setTimeout(() => resolve(['answer']), 5);
        }),
      initial && { initial },
    );
    const stop = effect(() => void data.current);
    const loaded = data.load({ throw: true }).catch(() => 'rejected');
    if (leave) stop();
    const result = await loaded;
    stop();
    return result;
  }

  test('with a reader that stays', async () => {
    expect(await outcome(false, [])).toEqual(['answer']);
  });

  test('without `initial`', async () => {
    expect([['answer'], 'rejected']).toContainEqual(await outcome(true));
  });

  test('with `initial`', async () => {
    expect([['answer'], 'rejected']).toContainEqual(await outcome(true, []));
  });
});

// D-39: with no reader `invalidate()` marks the answers that are kept, and not the request that runs. Its answer,
// from before the write, is then fresh for the whole `staleTime`.
describe('D-39: invalidate() during a load() that nothing reads', () => {
  async function loadingAfter(during: boolean) {
    let answer!: (value: string) => void;
    const thing = resource(() => new Promise<string>((resolve) => (answer = resolve)), { staleTime: 60_000 });
    const loaded = thing.load();
    if (during) void thing.invalidate();
    answer('before the write');
    await loaded;
    if (!during) void thing.invalidate();
    // With no reader `loading` is what the first reader will see: whether it asks again.
    return thing.loading;
  }

  test('after the answer it makes it old', async () => {
    expect(await loadingAfter(false)).toBe(true);
  });

  test('before the answer it does too', async () => {
    expect(await loadingAfter(true)).toBe(true);
  });
});

// D-16: a write is skipped when its text is the one written last, also when the page has cleared the storage
// since (which sends no event). The value is lost with the page.
describe('D-16: persisted, after localStorage.clear() in the same page', () => {
  async function storedAfter(...values: string[]) {
    const choice = persisted('ports-choice', 'first');
    choice.current = 'second';
    await settle();
    localStorage.clear();
    for (const value of values) choice.current = value;
    await settle();
    return localStorage.getItem('ports-choice');
  }

  test('stores another value', async () => {
    expect(await storedAfter('third')).toBe('"third"');
  });

  test('stores the value of before when it is set again', async () => {
    expect(await storedAfter('third', 'second')).toBe('"second"');
  });
});

// C-11: a nested object is copied when it is first read, not when it is given. Kept so: copying a whole answer at
// once costs what most readers never use. docs/state.md says it.
describe('C-11: a nested object is copied when it is first read', () => {
  function nameAfterChange(readFirst: boolean) {
    const answer = [{ name: 'given' }];
    const box = proxy({ data: null as typeof answer | null });
    box.data = answer;
    if (readFirst) void box.data[0]!.name;
    answer[0]!.name = 'changed by the caller';
    return box.data[0]!.name;
  }

  test('a change after the first read is not in the state', () => {
    expect(nameAfterChange(true)).toBe('given');
  });

  test('a change before it is', () => {
    expect(nameAfterChange(false)).toBe('changed by the caller');
  });
});

// C-24: `load()` fetches for the current source value, but where it is also the one that moves the source to an
// answer that is kept and fresh, it sends nothing.
describe('C-24: load() that moves the source to a kept answer fetches', () => {
  async function requests(order: string[]) {
    const source = proxy({ id: order[0]! });
    const asked: string[] = [];
    const thing = resource(
      () => source.id,
      async (id) => (asked.push(id), id),
      { staleTime: Infinity },
    );
    for (const id of order) {
      source.id = id;
      await thing.load();
    }
    return asked;
  }

  test('with a source that did not move', async () => {
    expect(await requests(['a', 'a'])).toEqual(['a', 'a']);
  });

  test('with a source that moved back', async () => {
    expect(await requests(['a', 'b', 'a'])).toEqual(['a', 'b', 'a']);
  });
});

describe('C-24: the same for refetch()', () => {
  test('a refetch() that moves the source to a kept answer fetches', async () => {
    const source = proxy({ id: 'a' });
    const asked: string[] = [];
    const thing = resource(
      () => source.id,
      async (id) => (asked.push(id), id),
      { staleTime: Infinity },
    );
    for (const id of ['a', 'b', 'a']) {
      source.id = id;
      await thing.refetch();
    }
    expect(asked).toEqual(['a', 'b', 'a']);
  });
});
