// `keyed`: a resource for each key.
import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { effect, signal } from '../src/graph';
import { inComponent, setServerRenderCheck } from '../src/guard';
import { proxy, setRenderCheck } from '../src/proxy';
import { keyed, resource, resourceGroup, type Keyed, type Resource } from '../src/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A family that answers with its key, in capitals, and a log of what it asked for. */
function family(max?: number) {
  const log: string[] = [];
  const made: string[] = [];
  const signals: AbortSignal[] = [];
  const of = keyed(
    (id: string) => {
      made.push(id);
      return resource(
        () => id,
        async (name, { signal }) => {
          log.push(name);
          signals.push(signal);
          await undefined;
          return name.toUpperCase();
        },
      );
    },
    { max },
  );
  return { of, log, made, signals };
}

/** A second later: what was asked for before may be dropped now. */
const later = () => vi.setSystemTime(Date.now() + 1000);

beforeEach(() => {
  vi.stubGlobal('document', {});
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  setRenderCheck(() => false);
  setServerRenderCheck(() => false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('a member is made once for a key, and `get` makes none', () => {
  const { of, made } = family();
  expect(of.get('a')).toBeUndefined();
  const a = of.of('a');
  expect(of.of('a')).toBe(a);
  expect(of.get('a')).toBe(a);
  expect(of.of('b')).not.toBe(a);
  expect(of.values()).toEqual([a, of.of('b')]);
  expect(made).toEqual(['a', 'b']);
  expectTypeOf(of).toEqualTypeOf<Keyed<string, Resource<string, string | undefined, string>>>();
});

test('a member may be made while a component renders, and nothing else may', () => {
  const { of } = family();
  setRenderCheck(() => true);
  expect(of.of('a').current).toBeUndefined();
  expect(() => resource(async () => 1)).toThrow('while a component was rendering');
  const broken = keyed((): Resource<number> => {
    throw new Error('mine');
  });
  expect(() => broken.of(1)).toThrow('mine');
  expect(() => resource(async () => 1)).toThrow('while a component was rendering');
});

test('making a member follows nothing', () => {
  const name = signal('a');
  const things = keyed((id: string) => resource(() => id + name.get(), async (key) => key));
  let runs = 0;
  const stop = effect(() => {
    runs++;
    things.of('x');
  });
  name.set('b');
  expect(runs).toBe(1);
  stop();
});

test('K5: loads at the same time each give their own answer, also more than `max`', async () => {
  const { of } = family(2);
  const names = ['first', 'second', 'third', 'fourth', 'fifth'];
  expect(await Promise.all(names.map((name) => of.of(name).load()))).toEqual(names.map((name) => name.toUpperCase()));
});

describe('K6: `max`', () => {
  test('the least recently asked for goes, once a second has passed', () => {
    const { of, made } = family(2);
    of.of('a');
    of.of('b');
    // A component that rendered with it may not have committed.
    of.of('c');
    expect(of.values()).toHaveLength(3);
    later();
    of.of('a');
    later();
    of.of('d');
    // `d` was asked for just now, so it is not one of the two.
    expect([of.get('a'), of.get('b'), of.get('c'), of.get('d')].map(Boolean)).toEqual([true, false, true, true]);
    expect(made).toEqual(['a', 'b', 'c', 'd']);
  });

  test('counts only those that nothing uses: what is on the screen pushes out nothing', async () => {
    const { of } = family(2);
    of.of('left1');
    of.of('left2');
    later();
    const stops = ['r1', 'r2', 'r3'].map((name) => {
      const member = of.of(name);
      return effect(() => void member.current);
    });
    await settle();
    later();
    of.of('new');
    expect(['left1', 'left2'].map((name) => of.get(name) !== undefined)).toEqual([true, true]);
    later();
    of.of('newer');
    // `new` is not used either now, so there are three, and the first goes.
    expect(['left1', 'left2', 'new'].map((name) => of.get(name) !== undefined)).toEqual([false, true, true]);
    for (const stop of stops) stop();
  });

  test('one that is read, or that has a request, stays', async () => {
    const { of } = family(1);
    const read = of.of('read');
    const stop = effect(() => void read.current);
    await settle();
    let answer!: (value: string) => void;
    const slow = keyed((id: string) => resource(() => id, () => new Promise<string>((resolve) => (answer = resolve))), { max: 1 });
    const loading = slow.of('slow').load();
    for (let i = 0; i < 3; i++) {
      later();
      of.of(`x${i}`);
      slow.of(`x${i}`);
    }
    expect(of.get('read')).toBe(read);
    expect(slow.get('slow')).toBeDefined();
    answer('there');
    expect(await loading).toBe('there');
    stop();
    await settle();
    later();
    of.of('y');
    slow.of('y');
    expect(of.get('read')).toBeUndefined();
    expect(slow.get('slow')).toBeUndefined();
  });

  // A component reads its member at commit, and the render before that may take longer than the second.
  test('one that is read only after it was dropped is the one of its key again', async () => {
    const { of, log } = family(2);
    const names = ['a', 'b', 'c', 'd', 'e'];
    const members = names.map((name) => (later(), of.of(name)));
    expect(of.get('a')).toBeUndefined();
    const stops = members.map((member) => effect(() => void member.current));
    await settle();
    expect(names.map((name) => of.of(name))).toEqual(members);
    for (const [i, name] of names.entries()) expect(of.of(name)).toBe(members[i]);
    expect(of.values()).toHaveLength(5);
    expect(log).toEqual(names);
    stops.forEach((stop) => stop());
  });

  test('R-2: one that somebody still has is the one of its key again, so that a key asks once', async () => {
    const { of, log, made } = family(1);
    const first = of.of('a');
    later();
    of.of('b');
    later();
    of.of('c');
    expect(of.get('a')).toBeUndefined();
    const second = of.of('a');
    expect(second).toBe(first);
    expect(of.get('a')).toBe(first);
    const stops = [first, second].map((member) => effect(() => void member.current));
    await settle();
    expect(log).toEqual(['a']);
    expect(made).toEqual(['a', 'b', 'c']);
    stops.forEach((stop) => stop());
  });

  test('one that is dropped is collected, also with a group', async () => {
    const all = resourceGroup('all');
    const things = keyed((id: string) => resource(() => id, async (name) => name, { groups: [all] }), { max: 1 });
    const collected: string[] = [];
    const registry = new FinalizationRegistry<string>((name) => collected.push(name));
    (() => registry.register(things.of('a'), 'a'))();
    await things.get('a')!.load();
    things.of('b');
    later();
    things.of('c');
    await vi.waitFor(() => {
      globalThis.gc!();
      expect(collected).toEqual(['a']);
    });
  });
});

describe('`max: 0` keeps none that nothing reads (D-36)', () => {
  test('one goes with its last reader, and the next one starts anew', async () => {
    const { of, log, signals } = family(0);
    const first = of.of('a');
    const stops = [1, 2].map(() => effect(() => void of.of('a').current));
    await settle();
    expect(first.current).toBe('A');
    stops[0]!();
    await settle();
    expect(of.get('a')).toBe(first);
    stops[1]!();
    await settle();
    expect(of.values()).toEqual([]);
    const second = of.of('a');
    expect(second).not.toBe(first);
    expect([second.current, second.loading]).toEqual([undefined, true]);
    const stop = effect(() => void second.current);
    stop();
    await settle();
    expect(of.values()).toEqual([]);
    expect(log).toEqual(['a', 'a']);
    expect(signals[1]!.aborted).toBe(true);
  });

  test('a reader that takes the place of the last one keeps it', async () => {
    const { of, log } = family(0);
    const one = of.of('a');
    const stop = effect(() => void one.current);
    await settle();
    stop();
    const next = effect(() => void one.current);
    await settle();
    expect(of.get('a')).toBe(one);
    expect(log).toEqual(['a']);
    next();
  });

  // A component reads its member at commit, and the render before that may take longer than a second.
  test('one that is read only after it was dropped is the one of its key again, until that reader goes', async () => {
    const { of, log } = family(0);
    const names = ['a', 'b', 'c'];
    const members = names.map((name) => (later(), of.of(name)));
    expect(names.map((name) => of.get(name))).toEqual([undefined, undefined, members[2]]);
    const stops = members.map((member) => effect(() => void member.current));
    await settle();
    expect(names.map((name) => of.of(name))).toEqual(members);
    expect(log).toEqual(names);
    for (const stop of stops) stop();
    await settle();
    expect(of.values()).toEqual([]);
  });

  test('one that another reader comes to after it went is the one of its key again', async () => {
    const { of } = family(0);
    const one = of.of('a');
    effect(() => void one.current)();
    await settle();
    expect(of.get('a')).toBeUndefined();
    const stop = effect(() => void one.current);
    expect(of.get('a')).toBe(one);
    stop();
  });

  test('R-2: one that nothing has read yet is the one of its key again, and starts anew once its reader went', async () => {
    const { of, log } = family(0);
    const first = of.of('a');
    later();
    of.of('b');
    expect(of.get('a')).toBeUndefined();
    const second = of.of('a');
    expect(second).toBe(first);
    const stops = [first, second].map((member) => effect(() => void member.current));
    await settle();
    expect(log).toEqual(['a']);
    stops.forEach((stop) => stop());
    await settle();
    expect(of.get('a')).toBeUndefined();
    expect(of.of('a')).not.toBe(first);
  });

  test('R-2: one that was dropped, read without being asked for and left does not come back', async () => {
    const { of } = family(0);
    const first = of.of('a');
    later();
    of.of('b');
    effect(() => void first.current)();
    await settle();
    expect(of.of('a')).not.toBe(first);
  });

  test('the reader of one that was replaced takes only its own away', async () => {
    const { of } = family(0);
    const first = of.of('a');
    effect(() => void first.current)();
    await settle();
    const second = of.of('a');
    expect(second).not.toBe(first);
    effect(() => void first.current)();
    await settle();
    expect(of.get('a')).toBe(second);
  });

  test('one that is loaded ahead is there for its first reader, however long that took', async () => {
    const { of, log } = family(0);
    const one = of.of('a');
    const loading = one.load();
    later();
    expect(await loading).toBe('A');
    of.of('b');
    expect(of.of('a')).toBe(one);
    const stop = effect(() => void one.current);
    expect(one.current).toBe('A');
    stop();
    await settle();
    expect(of.get('a')).toBeUndefined();
    expect(log[0]).toBe('a');
  });

  test('one whose reader goes while a `load` runs goes when that has ended', async () => {
    const { of } = family(0);
    const one = of.of('a');
    let answer!: (value: string) => void;
    const slow = keyed((id: string) => resource(() => id, () => new Promise<string>((resolve) => (answer = resolve))), { max: 0 });
    const member = slow.of('a');
    const loading = member.load();
    effect(() => void member.current)();
    await settle();
    expect(slow.get('a')).toBe(member);
    answer('there');
    expect(await loading).toBe('there');
    expect(slow.get('a')).toBeUndefined();
    expect(of.get('a')).toBe(one);
  });

  test('one that nothing reads goes when another is made, once a second has passed', () => {
    const { of } = family(0);
    of.of('a');
    of.of('b');
    expect(of.values()).toHaveLength(2);
    later();
    const last = of.of('c');
    expect(of.values()).toEqual([last]);
  });

  test('a `max` above 0 keeps one whose last reader has gone, and NaN is the default', async () => {
    for (const max of [1, NaN, undefined]) {
      const { of } = family(max);
      const one = of.of('a');
      effect(() => void one.current)();
      await settle();
      later();
      of.of('b');
      expect(of.get('a')).toBe(one);
    }
  });
});

test('a group reaches every member', async () => {
  const all = resourceGroup('all');
  const things = keyed((id: string) => resource(() => id, async (name) => name, { groups: [all], staleTime: Infinity }));
  await Promise.all(['a', 'b'].map((id) => things.of(id).load()));
  expect(things.values().map(({ current }) => current)).toEqual(['a', 'b']);
  all.clear();
  expect(things.values().map(({ current }) => current)).toEqual([undefined, undefined]);
});

describe('K10: the key', () => {
  test('is the same whatever the order of its properties, and state may be given', () => {
    const things = keyed((key: { a: number; b: number }) => resource(() => key, async ({ a, b }) => a + b));
    const one = things.of({ a: 1, b: 2 });
    expect(things.of({ b: 2, a: 1 })).toBe(one);
    expect(things.of(proxy({ a: 1, b: 2 }))).toBe(one);
    expect(things.of({ a: 2, b: 2 })).not.toBe(one);
  });

  test('is copied: a change of the object that was given changes no member', async () => {
    const things = keyed((key: { id: number }) => resource(() => key, async ({ id }) => id));
    const key = { id: 1 };
    const one = things.of(key);
    key.id = 2;
    expect(await one.load()).toBe(1);
  });

  test('throws when it has no JSON form', () => {
    const things = keyed((key: unknown) => resource(() => String(key), async () => 1));
    expect(() => things.of(new Map())).toThrow('keyed() was asked for a key that cannot be turned into JSON');
    expect(() => things.get(() => {})).toThrow('cannot be turned into JSON');
  });
});

describe('K8: on a server', () => {
  beforeEach(() => vi.stubGlobal('document', undefined));

  test('nothing is kept: each call gives a member of its own', async () => {
    const { of } = family();
    const one = of.of('a');
    await one.load();
    expect(one.current).toBe('A');
    const other = of.of('a');
    expect(other).not.toBe(one);
    expect(other.current).toBeUndefined();
    expect(of.get('a')).toBeUndefined();
    expect(of.values()).toEqual([]);
  });

  test('a member that a request makes is its own, so it may load', async () => {
    const { of } = family();
    setServerRenderCheck(() => true);
    const one = inComponent(() => of.of('a'));
    expect(await one.load()).toBe('A');
    expect(one.current).toBe('A');
  });
});

describe('keys() and delete()', () => {
  test('keys() gives the key of each resource as it was asked for, in the order of values()', () => {
    const of = keyed((key: { id: number }) => resource(() => key.id, async (id) => id));
    const key = { id: 1 };
    const one = of.of(key);
    key.id = 7;
    of.of({ id: 2 });
    expect(of.keys()).toEqual([{ id: 1 }, { id: 2 }]);
    expect(of.values()[0]).toBe(one);
    of.of({ id: 1 });
    expect(of.keys()).toEqual([{ id: 2 }, { id: 1 }]);
  });

  test('one that nothing reads leaves, and the next that asks for its key asks the server', async () => {
    const { of, log } = family();
    const user = of.of('a');
    await user.load();
    of.of('b');
    of.delete('a');
    of.delete('never asked for');
    expect([of.get('a'), of.keys(), user.current]).toEqual([undefined, ['b'], undefined]);
    await of.of('a').load();
    expect(log).toEqual(['a', 'a']);
  });

  test('a request of one that nothing reads is aborted', async () => {
    const { of, signals } = family();
    void of.of('a').load();
    of.delete('a');
    await settle();
    expect(signals.map((one) => one.aborted)).toEqual([true]);
    expect(of.keys()).toEqual([]);
  });

  test('one that is read stays the one of its key, and asks anew', async () => {
    const { of, log } = family();
    const user = of.of('a');
    const seen: unknown[] = [];
    const stop = effect(() => void seen.push(user.current));
    await settle();
    of.delete('a');
    expect(of.of('a')).toBe(user);
    await settle();
    expect(seen).toEqual([undefined, 'A', undefined, 'A']);
    expect(log).toEqual(['a', 'a']);
    stop();
  });

  test('a render that had asked for it before, and reads it after, is no second one', async () => {
    const { of } = family();
    const user = of.of('a');
    await user.load();
    of.delete('a');
    const stop = effect(() => void user.current);
    expect(of.get('a')).toBe(user);
    expect(of.keys()).toEqual(['a']);
    expect(user.current).toBe(undefined);
    await settle();
    expect(user.current).toBe('A');
    stop();
  });

  test('one that `max` had dropped comes back without the answers that were deleted', async () => {
    const { of } = family(1);
    const a = of.of('a');
    await a.load();
    of.of('b');
    later();
    of.of('c');
    expect(of.get('a')).toBe(undefined);
    of.delete('a');
    expect(of.of('a').current).toBe(undefined);
    expect(a.current).toBe(undefined);
  });
});

test('one that `max` drops loses its answers: nothing could clear them any more', async () => {
  const { of } = family(1);
  await of.of('a').load();
  of.of('b');
  later();
  of.of('c');
  expect(of.keys()).not.toContain('a');
  for (const one of of.values()) one.clear();
  expect(of.of('a').current).toBe(undefined);
});
