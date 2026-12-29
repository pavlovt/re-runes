import { afterEach, describe, expect, test, vi } from 'vitest';
import { batch, computed, effect, signal } from '../src/graph';
import {
  frozenSnapshot,
  frozenView,
  isFollowed,
  isProxy,
  keySources,
  proxy,
  proxyVersion,
  raw,
  setReadHook,
  setRenderCheck,
  snapshot,
  state,
  withSnapshots,
} from '../src/proxy';

/** Runs `read` in an effect and counts how often it re-runs. */
function watch(read: () => unknown) {
  const run = vi.fn();
  effect(() => {
    run(read());
  });
  return { reruns: () => run.mock.calls.length - 1, last: () => run.mock.lastCall![0] };
}

describe('proxy', () => {
  test('does not change the source object', () => {
    const source = { nested: { n: 1 }, list: [1] };
    const p = proxy(source);
    p.nested.n = 2;
    p.list.push(2);
    expect(source).toEqual({ nested: { n: 1 }, list: [1] });
  });

  test('accepts frozen input', () => {
    const p = proxy(Object.freeze({ nested: Object.freeze({ n: 1 }) })) as { nested: { n: number } };
    p.nested.n = 2;
    expect(p.nested.n).toBe(2);
  });

  test('leaves other kinds of objects alone', () => {
    class Thing {}
    for (const value of [new Thing(), new Date(), new Map(), new Set(), 1, 'a', null]) {
      expect(proxy(value)).toBe(value);
    }
    const p = proxy({ date: new Date() });
    expect(isProxy(p.date)).toBe(false);
  });

  test('returns the same proxy for the same nested object', () => {
    const p = proxy({ a: { b: {} } });
    expect(p.a).toBe(p.a);
    expect(proxy(p.a)).toBe(p.a);
    expect(isProxy(p.a.b)).toBe(true);
  });

  test('notifies per property', () => {
    const p = proxy({ a: 1, b: 1 });
    const a = watch(() => p.a);
    p.b = 2;
    expect(a.reruns()).toBe(0);
    p.a = 2;
    expect(a.reruns()).toBe(1);
  });

  test('notifies when a missing property appears or is deleted', () => {
    const p = proxy<{ a?: number }>({});
    const a = watch(() => p.a);
    p.a = 1;
    delete p.a;
    expect(a.reruns()).toBe(2);
  });

  test('Object.keys, in, for…in and hasOwn follow the set of keys', () => {
    const p = proxy<Record<string, number>>({ a: 1 });
    const keys = watch(() => Object.keys(p).join());
    const has = watch(() => 'b' in p);
    const own = watch(() => Object.prototype.hasOwnProperty.call(p, 'b'));
    const loop = watch(() => {
      let found = '';
      for (const key in p) found += key;
      return found;
    });
    p.a = 2;
    expect(keys.reruns()).toBe(0);
    p.b = 1;
    expect([keys.last(), has.last(), own.last(), loop.last()]).toEqual(['a,b', true, true, 'ab']);
    delete p.b;
    expect([keys.last(), has.last()]).toEqual(['a', false]);
  });

  test.each<[string, (list: number[]) => void, number[]]>([
    ['push', (l) => l.push(4), [3, 1, 2, 4]],
    ['pop', (l) => l.pop(), [3, 1]],
    ['shift', (l) => l.shift(), [1, 2]],
    ['unshift', (l) => l.unshift(0), [0, 3, 1, 2]],
    ['splice', (l) => l.splice(1, 1, 8, 9), [3, 8, 9, 2]],
    ['sort', (l) => l.sort(), [1, 2, 3]],
    ['reverse', (l) => l.reverse(), [2, 1, 3]],
    ['index write', (l) => (l[0] = 7), [7, 1, 2]],
    ['write past the end', (l) => (l[3] = 7), [3, 1, 2, 7]],
    ['length', (l) => (l.length = 1), [3]],
  ])('array %s notifies once', (_, mutate, expected) => {
    const list = proxy([3, 1, 2]);
    const joined = watch(() => list.join());
    mutate(list);
    expect(joined.reruns()).toBe(1);
    expect(joined.last()).toBe(expected.join());
  });

  test('length and removed indexes notify their readers', () => {
    const list = proxy([1, 2, 3]);
    const length = watch(() => list.length);
    const third = watch(() => list[2]);
    list.push(4);
    expect(length.last()).toBe(4);
    list.length = 1;
    expect([length.last(), third.last()]).toEqual([1, undefined]);
  });

  test('an effect that pushes does not subscribe to the array', () => {
    const list = proxy<number[]>([]);
    const run = vi.fn();
    effect(() => {
      run();
      list.push(1);
    });
    list.push(2);
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('getters see the proxy and are tracked', () => {
    const p = proxy({
      n: 1,
      get double() {
        return this.n * 2;
      },
    });
    const double = watch(() => p.double);
    p.n = 2;
    expect(double.last()).toBe(4);
  });

  test('shared objects in one proxy() share one proxy', () => {
    const shared = { n: 1 };
    const p = proxy({ a: shared, b: shared });
    expect(p.a).toBe(p.b);
    const seenB = watch(() => p.b.n);
    p.a.n = 2;
    expect(p.b.n).toBe(2);
    expect(seenB.reruns()).toBe(1);
    expect(seenB.last()).toBe(2);
    expect(shared.n).toBe(1);
    const snap = frozenSnapshot(p);
    expect(snap.a).toBe(snap.b);

    p.a = { n: 9 };
    const snap2 = frozenSnapshot(p);
    p.b.n = 3;
    expect(frozenSnapshot(p)).not.toBe(snap2);
    expect(frozenSnapshot(p).b.n).toBe(3);

    const other = proxy(shared);
    other.n = 42;
    expect(p.b.n).toBe(3);
  });

  test('reassigning or re-pushing a detached template creates a fresh proxy', () => {
    const template = { count: 0 };
    const s = proxy({ current: template });
    s.current.count = 5;
    s.current = template;
    expect(s.current.count).toBe(0);

    const list = proxy([template]);
    list[0]!.count = 5;
    list.pop();
    list.push(template);
    expect(list[0]!.count).toBe(0);

    const cyclic: { count: number; self?: unknown } = { count: 0 };
    cyclic.self = cyclic;
    const holder = proxy({ item: cyclic });
    holder.item.count = 5;
    holder.item = cyclic;
    expect(holder.item.count).toBe(0);
    expect(holder.item.self).toBe(holder.item);
  });

  test('defineProperty notifies on accessor-to-data, attribute changes, and skips no-ops', () => {
    const acc = proxy<{ a: number | undefined }>({
      get a() {
        return 1;
      },
    });
    const accVal = watch(() => acc.a);
    const accDesc = watch(() => Object.getOwnPropertyDescriptor(acc, 'a')?.get !== undefined);
    const accSnapBefore = frozenSnapshot(acc);
    Object.defineProperty(acc, 'a', { value: undefined, configurable: true, enumerable: true });
    expect(acc.a).toBeUndefined();
    expect(accVal.reruns()).toBe(1);
    expect(accDesc.last()).toBe(false);
    expect(frozenSnapshot(acc)).not.toBe(accSnapBefore);

    const obj = proxy({ a: 1 });
    const keys = watch(() => Object.keys(obj).join());
    const snapBefore = frozenSnapshot(obj);
    Object.defineProperty(obj, 'a', { value: 1, enumerable: false });
    expect(keys.last()).toBe('');
    expect(keys.reruns()).toBe(1);
    expect('a' in frozenSnapshot(obj)).toBe(false);
    expect(frozenSnapshot(obj)).not.toBe(snapBefore);

    const obj2 = proxy({ a: 1 });
    const keys2 = watch(() => Object.keys(obj2).join());
    Object.defineProperty(obj2, 'a', { enumerable: false });
    expect(keys2.last()).toBe('');
    expect(keys2.reruns()).toBe(1);

    const noop = proxy({ a: 1 });
    const noopVal = watch(() => noop.a);
    const noopKeys = watch(() => Object.keys(noop).join());
    const noopSnap = frozenSnapshot(noop);
    noop.a = 1;
    expect(noopVal.reruns()).toBe(0);
    expect(noopKeys.reruns()).toBe(0);
    expect(frozenSnapshot(noop)).toBe(noopSnap);
  });

  test.each([null, false, ''])('shrinking array via length = %s unlinks and notifies element 0', (nextLength) => {
    const first = proxy({ n: 1 });
    const second = proxy({ n: 2 });
    const list = proxy([first, second]);
    const zero = watch(() => list[0]);
    const keys = watch(() => Object.keys(list).join());
    (list as unknown as { length: unknown }).length = nextLength;
    expect(list.length).toBe(0);
    expect(zero.reruns()).toBe(1);
    expect(zero.last()).toBeUndefined();
    expect(keys.last()).toBe('');
    const snap = frozenSnapshot(list);
    first.n = 99;
    second.n = 88;
    expect(frozenSnapshot(list)).toBe(snap);
  });

  test('shrinking sparse array is fast and notifies dropped key', () => {
    const sparse = proxy([] as number[]);
    sparse[1_000_000_000] = 1;
    const atEnd = watch(() => sparse[1_000_000_000]);
    const keys = watch(() => Object.keys(sparse).join());
    const start = performance.now();
    sparse.length = 0;
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(200);
    expect(sparse.length).toBe(0);
    expect(atEnd.last()).toBeUndefined();
    expect(keys.last()).toBe('');
  });

  test('refuses preventExtensions, setPrototypeOf, and non-configurable non-writable proxy properties', () => {
    const p = proxy({ a: { n: 1 }, b: 1 });
    expect(() => Object.freeze(p)).toThrow(TypeError);
    expect(() => Object.seal(p)).toThrow(TypeError);
    expect(() => Object.preventExtensions(p)).toThrow(TypeError);
    expect(() => Object.setPrototypeOf(p, {})).toThrow(TypeError);

    void p.a;
    expect(() => Object.defineProperty(p, 'a', { writable: false, configurable: false })).toThrow(TypeError);
    expect(() => Object.defineProperty(p, 'b', { writable: false, configurable: false })).not.toThrow();

    setRenderCheck(() => true);
    try {
      expect(p.a.n).toBe(1);
      expect(Object.isFrozen(p.a)).toBe(true);
    } finally {
      setRenderCheck(() => false);
    }
  });
});

describe('built-in collections', () => {
  test('the warning for a plain Map names no framework', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    void proxy({ map: new Map() }).map;
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('ReactiveMap from the "/reactivity" entry'));
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('@re-runes/react'));
    warn.mockRestore();
  });

  test('a Map or Set in state is named once in a warning, a reactive one is not', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { ReactiveMap } = await import('../src/reactivity');
    const tags = new Set(['a']);
    const p = proxy({ byId: new Map(), tags, live: new ReactiveMap() });
    void [p.byId, p.tags, p.tags, p.live];
    state(tags);
    expect(warn.mock.calls.map(([message]) => String(message).match(/a (Map|Set)/)?.[1])).toEqual([
      'Map',
      'Set',
    ]);
    expect(String(warn.mock.calls[0]![0])).toContain('ReactiveMap');
    warn.mockRestore();
  });
});

describe('state and raw', () => {
  test('state proxies assigned values', () => {
    const s = state({ n: 1 });
    const n = watch(() => s.get().n);
    s.get().n = 2;
    s.set({ n: 3 });
    s.get().n = 4;
    expect(n.reruns()).toBe(3);
    expect(isProxy(s.get())).toBe(true);
  });

  test('raw only notifies on assignment', () => {
    const r = raw({ n: 1 });
    const n = watch(() => r.get().n);
    r.get().n = 2;
    expect(n.reruns()).toBe(0);
    expect(isProxy(r.get())).toBe(false);
    r.set({ n: 3 });
    expect(n.last()).toBe(3);
  });
});

describe('snapshot', () => {
  test('is a deep plain copy that the original does not follow', () => {
    const p = proxy({ a: { list: [1] } });
    const copy = snapshot(p);
    expect(isProxy(copy)).toBe(false);
    expect(isProxy(copy.a.list)).toBe(false);
    copy.a.list.push(2);
    expect(p.a.list).toHaveLength(1);
    expect(() => structuredClone(snapshot(p))).not.toThrow();
  });

  test('handles cycles', () => {
    const p = proxy<{ self?: unknown }>({});
    p.self = p;
    const copy = snapshot(p);
    expect(copy.self).toBe(copy);
  });

  test('is tracked', () => {
    const p = proxy({ a: { n: 1 } });
    const text = watch(() => JSON.stringify(snapshot(p)));
    p.a.n = 2;
    expect(text.last()).toBe('{"a":{"n":2}}');
  });

  test('clones built-ins and unwraps proxies inside Map and Set', () => {
    const date = new Date(12345);
    const re = /ab/gi;
    re.lastIndex = 2;
    const keyProxy = proxy({ k: 1 });
    const valProxy = proxy({ v: 2 });
    const itemProxy = proxy({ i: 3 });
    const map = new Map<unknown, unknown>([[keyProxy, valProxy]]);
    map.set('self', map);
    const set = new Set<unknown>([itemProxy]);
    set.add(set);
    const dv = new DataView(new Uint8Array([1, 2, 3, 4]).buffer, 1, 2);
    const u8 = new Uint8Array([10, 20, 30]);
    const i32 = new Int32Array([-5, 5]);

    const copy = snapshot({ date, re, map, set, dv, u8, i32, sharedDate: date });
    expect(copy.date).not.toBe(date);
    expect(copy.date.getTime()).toBe(12345);
    expect(copy.sharedDate).toBe(copy.date);

    expect(copy.re).not.toBe(re);
    expect(copy.re.source).toBe('ab');
    expect(copy.re.flags).toBe('gi');
    expect(copy.re.lastIndex).toBe(2);

    expect(copy.map).not.toBe(map);
    expect(copy.map.get('self')).toBe(copy.map);
    const [[copiedKey, copiedVal]] = [...copy.map.entries()].filter(([k]) => k !== 'self') as [
      [{ k: number }, { v: number }],
    ];
    expect(copiedKey).toEqual({ k: 1 });
    expect(isProxy(copiedKey)).toBe(false);
    expect(copiedVal).toEqual({ v: 2 });
    expect(isProxy(copiedVal)).toBe(false);

    expect(copy.set).not.toBe(set);
    expect(copy.set.has(copy.set)).toBe(true);
    const [copiedItem] = [...copy.set].filter((x) => x !== copy.set) as [{ i: number }];
    expect(copiedItem).toEqual({ i: 3 });
    expect(isProxy(copiedItem)).toBe(false);

    expect(copy.dv).not.toBe(dv);
    expect(copy.dv.byteLength).toBe(2);
    expect(copy.dv.getUint8(0)).toBe(2);
    copy.dv.setUint8(0, 99);
    expect(dv.getUint8(0)).toBe(2);

    expect(copy.u8).not.toBe(u8);
    expect([...copy.u8]).toEqual([10, 20, 30]);
    copy.u8[0] = 99;
    expect(u8[0]).toBe(10);

    expect(copy.i32).not.toBe(i32);
    expect([...copy.i32]).toEqual([-5, 5]);
    copy.i32[0] = 99;
    expect(i32[0]).toBe(-5);
  });
});

describe('frozenSnapshot', () => {
  const make = () => proxy({ a: { n: 1 }, b: { list: [{ id: 1 }] } });

  test('is frozen all the way down and cached', () => {
    const p = make();
    const snap = frozenSnapshot(p);
    expect(Object.isFrozen(snap)).toBe(true);
    expect(Object.isFrozen(snap.b.list)).toBe(true);
    expect(Object.isFrozen(snap.b.list[0])).toBe(true);
    expect(frozenSnapshot(p)).toBe(snap);
    expect(frozenSnapshot(p.b)).toBe(snap.b);
  });

  test('shares unchanged parts and replaces changed ones', () => {
    const p = make();
    const before = frozenSnapshot(p);
    p.b.list.push({ id: 2 });
    const after = frozenSnapshot(p);
    expect(after).not.toBe(before);
    expect(after.a).toBe(before.a);
    expect(after.b).not.toBe(before.b);
    expect(after.b.list).not.toBe(before.b.list);
    expect(after.b.list[0]).toBe(before.b.list[0]);
    expect(before.b.list).toHaveLength(1);
  });

  test('sees a change made deep below', () => {
    const p = make();
    const before = frozenSnapshot(p);
    p.b.list[0]!.id = 9;
    expect(frozenSnapshot(p).b.list[0]!.id).toBe(9);
    expect(before.b.list[0]!.id).toBe(1);
  });

  test('stops following an object that was removed', () => {
    const p = proxy({ item: { n: 1 } });
    const old = p.item;
    p.item = { n: 2 };
    const snap = frozenSnapshot(p);
    old.n = 5;
    expect(frozenSnapshot(p)).toBe(snap);
  });

  test('follows an object held in two places', () => {
    const shared = proxy({ n: 1 });
    const p = proxy({ x: shared, y: shared });
    frozenSnapshot(p);
    p.x = { n: 0 };
    shared.n = 2;
    expect(frozenSnapshot(p).y.n).toBe(2);
  });

  test('handles cycles', () => {
    const p = proxy<{ n: number; child: { parent?: any } }>({ n: 1, child: {} });
    p.child.parent = p;
    const snap = frozenSnapshot(p);
    expect(snap.child.parent).toBe(snap);
    p.n = 2;
    expect(frozenSnapshot(p).child.parent.n).toBe(2);
  });

  test('re-runs a reader on any change below, and only below', () => {
    const p = make();
    const b = watch(() => frozenSnapshot(p.b));
    p.a.n = 2;
    expect(b.reruns()).toBe(0);
    p.b.list[0]!.id = 3;
    expect(b.reruns()).toBe(1);
  });

  test('works through a computed', () => {
    const p = make();
    const c = computed(() => frozenSnapshot(p.a));
    const first = c.get();
    p.a.n = 2;
    expect(c.get()).not.toBe(first);
  });
});

describe('snapshot mode', () => {
  afterEach(() => setRenderCheck(() => false));
  const make = () => proxy({ a: { n: 1 }, list: [1] });

  test('mutating a snapshot names the fix', () => {
    const snap = frozenSnapshot(make());
    expect(() => snap.list.push(2)).toThrow(/read-only snapshot/);
    expect(() => (snap.a.n = 2)).toThrow(/read-only snapshot/);
    expect(() => delete (snap as { a?: unknown }).a).toThrow(/read-only snapshot/);
  });

  test('during render, reads return snapshots and primitives stay as they are', () => {
    const p = make();
    setRenderCheck(() => true);
    const a = p.a;
    expect(Object.isFrozen(a)).toBe(true);
    expect(a).toBe(frozenSnapshot(p.a));
    expect(a.n).toBe(1);
    setRenderCheck(() => false);
    expect(Object.isFrozen(p.a)).toBe(false);
  });

  test('a computed first run during render still keeps live state', () => {
    const p = make();
    const a = computed(() => p.a);
    setRenderCheck(() => true);
    a.get();
    setRenderCheck(() => false);
    a.get().n = 2;
    expect(p.a.n).toBe(2);
  });

  test('withSnapshots affects its computed only, and follows changes', () => {
    const p = make();
    const live = computed(() => p.a);
    const frozen = computed(() => withSnapshots(() => [p.a, live.get()] as const));
    const [first, inner] = frozen.get();
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(inner)).toBe(false);
    p.a.n = 2;
    expect(frozen.get()[0].n).toBe(2);
  });

  test('a snapshot written back into state becomes a live copy', () => {
    const p = make();
    const snap = frozenSnapshot(p);
    const copy = proxy(snap);
    copy.a.n = 5;
    expect([copy.a.n, snap.a.n, p.a.n]).toEqual([5, 1, 1]);
  });

  test('indexOf, lastIndexOf and includes find an item by its snapshot from render', () => {
    const p = proxy({ list: [{ n: 1 }, { n: 2 }, { n: 1 }] });
    setRenderCheck(() => true);
    const [first, second] = p.list;
    setRenderCheck(() => false);
    expect(p.list.indexOf(second!)).toBe(1);
    expect(p.list.lastIndexOf(first!)).toBe(0);
    expect(p.list.includes(first!)).toBe(true);
    // An older snapshot of the item still finds it.
    p.list[1]!.n = 5;
    expect(p.list.indexOf(second!)).toBe(1);
    // A plain object with the same contents is another object.
    expect(p.list.indexOf({ n: 1 })).toBe(-1);
    expect(p.list.indexOf(p.list[2]!)).toBe(2);
  });

  test('proxyVersion changes with anything below', () => {
    const p = make();
    frozenSnapshot(p);
    const version = proxyVersion(p)!.peek();
    p.a.n = 2;
    expect(proxyVersion(p)!.peek()).toBeGreaterThan(version);
    expect(proxyVersion(1)).toBeUndefined();
  });
});

describe('frozenView', () => {
  test('freezes state held in plain arrays and objects', () => {
    const p = proxy({ n: 1 });
    const list = [p, 2];
    const view = frozenView({ list });
    expect(view.list[0]).toBe(frozenSnapshot(p));
    expect(() => (view.list as unknown[]).push(1)).toThrow(/read-only snapshot/);
    expect(Object.isFrozen(list)).toBe(false);
  });

  test('returns a value holding no state unchanged', () => {
    const value = { a: [1, { b: 2 }], date: new Date() };
    expect(frozenView(value)).toBe(value);
    expect(Object.isFrozen(value.a)).toBe(false);
  });

  test('handles cycles', () => {
    const value: { self?: unknown; p: object } = { p: proxy({}) };
    value.self = value;
    const view = frozenView(value);
    expect(view.self).toBe(view);
  });

  test('returns plain cyclic data unchanged and freezes only reactive-reaching subgraphs', () => {
    const a: { self?: unknown; b?: unknown } = {};
    const b: { a?: unknown } = { a };
    a.self = a;
    a.b = b;
    expect(frozenView(a)).toBe(a);
    expect(Object.isFrozen(a)).toBe(false);
    expect(Object.isFrozen(b)).toBe(false);

    const p = proxy({ n: 1 });
    const plainCycle: { self?: unknown } = {};
    plainCycle.self = plainCycle;
    const left: { right?: typeof right; plain?: typeof plainCycle } = { plain: plainCycle };
    const right: { left?: typeof left; p: typeof p } = { left, p };
    left.right = right;

    const view = frozenView(left);
    expect(view).not.toBe(left);
    expect(Object.isFrozen(view)).toBe(true);
    expect(view.right?.left).toBe(view);
    expect(view.right?.p).toBe(frozenSnapshot(p));
    expect(view.plain).toBe(plainCycle);
    expect(Object.isFrozen(plainCycle)).toBe(false);
  });
});

describe('an object that holds itself', () => {
  type Ping = { pong: { ping: Ping; pang: string } };
  const make = (): Ping => {
    const start = {} as Ping;
    start.pong = { ping: start, pang: 'hello!' };
    return start;
  };

  test('reads as the same state at every level, and a change shows at every level', () => {
    const ping = proxy(make());
    expect(ping.pong.ping).toBe(ping);
    expect(ping.pong.ping.pong.ping.pong.pang).toBe('hello!');
    ping.pong.pang = 'bye';
    expect(ping.pong.ping.pong.pang).toBe('bye');
  });

  test('has a snapshot and a frozen snapshot that hold themselves', () => {
    const ping = proxy(make());
    const copy = snapshot(ping);
    expect(copy.pong.ping).toBe(copy);
    const frozen = frozenSnapshot(ping);
    expect(frozen.pong.ping).toBe(frozen);
    expect(frozen.pong.pang).toBe('hello!');
  });

  test('is followed by an effect, and a change below reaches the top', () => {
    const ping = proxy(make());
    const seen: string[] = [];
    const stop = effect(() => void seen.push(ping.pong.ping.pong.pang));
    ping.pong.pang = 'bye';
    expect(seen).toEqual(['hello!', 'bye']);
    stop();
  });

  test('two states made of one such object are still independent', () => {
    const start = make();
    const a = proxy(start);
    const b = proxy(start);
    a.pong.pang = 'a';
    expect(b.pong.pang).toBe('hello!');
  });
});

async function forceGC(): Promise<void> {
  expect(typeof globalThis.gc).toBe('function');
  for (let i = 0; i < 3; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    globalThis.gc!();
  }
}

describe('proxy memory and pruning (M33)', () => {
  test('Leak 1a: shared state wrapped in temporary local proxy allows local proxy GC and lazy pruning', async () => {
    const shared = proxy({ n: 1 });
    const seen: number[] = [];
    const stop = effect(() => {
      seen.push(shared.n);
    });

    const wrapOnce = () => {
      const local = proxy({ ref: shared });
      void local.ref.n;
      return new WeakRef(local);
    };
    const localRefs: WeakRef<object>[] = [];
    for (let i = 0; i < 50; i++) localRefs.push(wrapOnce());

    await forceGC();
    expect(localRefs.filter((r) => r.deref() !== undefined)).toHaveLength(0);

    let capturedOwner: object | undefined;
    setReadHook((owner) => {
      capturedOwner = owner;
    });
    setRenderCheck(() => true);
    try {
      void shared.n;
    } finally {
      setRenderCheck(() => false);
      setReadHook(null);
    }
    expect(isFollowed(capturedOwner!, 'n', [new Map([[proxyVersion(shared)!, 0]])])).toBe(true);
    expect(isFollowed(capturedOwner!, 'n', [new Map()])).toBe(false);

    const anotherRef = wrapOnce();
    await forceGC();
    expect(anotherRef.deref()).toBeUndefined();

    shared.n = 2;
    expect(shared.n).toBe(2);
    expect(seen).toEqual([1, 2]);
    stop();
  });

  test('Leak 1b: extracted child outlives abandoned parent (including meta.seen) and preserves subtree sharing', async () => {
    const template = { child: { n: 1 } };
    let child!: { n: number };
    const makeParent = () => {
      const parent = proxy(template);
      child = parent.child;
      return new WeakRef(parent);
    };
    const parentRef = makeParent();
    await forceGC();
    expect(parentRef.deref()).toBeUndefined();

    const seen: number[] = [];
    const stop = effect(() => {
      seen.push(child.n);
    });
    child.n = 2;
    expect(seen).toEqual([1, 2]);
    stop();

    const leaf = { v: 1 };
    const outerTemplate = { sub: { x: leaf, y: leaf } };
    let sub!: { x: { v: number }; y: { v: number } };
    const makeOuter = () => {
      const outer = proxy(outerTemplate);
      sub = outer.sub;
      void sub.x;
      return new WeakRef(outer);
    };
    const outerRef = makeOuter();
    await forceGC();
    expect(outerRef.deref()).toBeUndefined();
    expect(sub.x).toBe(sub.y);
    sub.x.v = 5;
    expect(sub.y.v).toBe(5);

    const outerTemplate2 = { sub: { x: leaf, y: leaf } };
    let sub2!: { x: { v: number }; y: { v: number } };
    const makeOuter2 = () => {
      const outer = proxy(outerTemplate2);
      sub2 = outer.sub;
      return new WeakRef(outer);
    };
    const outerRef2 = makeOuter2();
    await forceGC();
    expect(outerRef2.deref()).toBeUndefined();
    expect(sub2.x).toBe(sub2.y);

    const detached = sub2.x;
    detached.v = 99;
    sub2.x = { v: 10 };
    sub2.y = { v: 20 };
    sub2.x = leaf;
    expect(sub2.x).not.toBe(detached);
    expect(sub2.x.v).toBe(1);
  });

  test('Leak 2a: deleted dynamic keys prune PropSignals (computed + keySources and live Object.keys effect)', async () => {
    const p1 = proxy<Record<string, number>>({});
    const refs1: WeakRef<object>[] = [];
    const addAndRead = (i: number) => {
      const k = `k${i}`;
      p1[k] = i;
      const c = computed(() => p1[k]);
      c.get();
      const sources = keySources(p1, [k])!;
      refs1.push(new WeakRef(sources[0]!));
    };
    for (let i = 0; i < 10_000; i++) addAndRead(i);
    for (let i = 0; i < 10_000; i++) delete p1[`k${i}`];
    await forceGC();
    expect(refs1.filter((r) => r.deref() !== undefined)).toHaveLength(0);

    const p2 = proxy<Record<string, number>>({});
    batch(() => {
      for (let i = 0; i < 10_000; i++) p2[`k${i}`] = i;
    });
    let keyCount = 0;
    const stop = effect(() => {
      const keys = Object.keys(p2);
      keyCount = keys.length;
      for (const k of keys) void p2[k];
    });
    expect(keyCount).toBe(10_000);
    const refs2: WeakRef<object>[] = [];
    const collectRefs2 = () => {
      for (let i = 0; i < 10_000; i++) {
        const sources = keySources(p2, [`k${i}`])!;
        refs2.push(new WeakRef(sources[0]!));
      }
    };
    collectRefs2();
    batch(() => {
      for (let i = 0; i < 10_000; i++) delete p2[`k${i}`];
    });
    expect(keyCount).toBe(0);
    await forceGC();
    expect(refs2.filter((r) => r.deref() !== undefined)).toHaveLength(0);
    stop();
  });

  test('Leak 2b: array truncation and unwatched missing keys prune PropSignals', async () => {
    const arr = proxy(Array.from({ length: 1_000 }, (_, i) => i));
    const arrRefs: WeakRef<object>[] = [];
    const trackIndex = (i: number) => {
      const c = computed(() => arr[i]);
      c.get();
      arrRefs.push(new WeakRef([...c.deps.keys()][0]!));
    };
    for (let i = 0; i < 1_000; i++) trackIndex(i);
    arr.length = 0;
    await forceGC();
    expect(arrRefs.filter((r) => r.deref() !== undefined)).toHaveLength(0);

    const obj = proxy<Record<string, number>>({});
    const missingRefs: WeakRef<object>[] = [];
    const watchMissing = (key: string) => {
      const stop = effect(() => void obj[key]);
      missingRefs.push(new WeakRef(keySources(obj, [key])![0]!));
      stop();
    };
    for (let i = 0; i < 1_000; i++) watchMissing(`missing${i}`);
    await forceGC();
    expect(missingRefs.filter((r) => r.deref() !== undefined)).toHaveLength(0);
  });

  test('regression: unsubscribed computed still sees updates after effect stops', () => {
    const p = proxy({ a: 1, b: 0 });
    const c = computed(() => p.a);
    const stop = effect(() => void c.get());
    expect(c.get()).toBe(1);
    stop();
    p.a = 42;
    expect(c.get()).toBe(42);

    // Re-watching after unwatch with no intervening write avoids spurious recompute and sees future writes.
    let runs = 0;
    const c2 = computed(() => {
      runs++;
      return p.a;
    });
    const stop1 = effect(() => void c2.get());
    expect(runs).toBe(1);
    stop1();
    const seen: number[] = [];
    const stop2 = effect(() => {
      seen.push(c2.get());
    });
    expect(runs).toBe(1);
    p.a = 99;
    expect(seen).toEqual([42, 99]);
    stop2();

    // Switching an effect between two computeds reading the same property stays subscribed.
    const ca = computed(() => p.a);
    const cb = computed(() => p.a);
    cb.get();
    const flag = signal(true);
    const switched: number[] = [];
    const stopSwitch = effect(() => {
      switched.push(flag.get() ? ca.get() : cb.get());
    });
    flag.set(false);
    p.a = 100;
    expect(switched).toEqual([99, 99, 100]);
    stopSwitch();

    // Unrelated property write while unwatched still refreshes stale PropSignal safely.
    const c3 = computed(() => p.a);
    const stop3 = effect(() => void c3.get());
    stop3();
    p.b = 1;
    p.a = 101;
    expect(c3.get()).toBe(101);
  });

  test('regression: effect watching deleted property still sees re-creation', () => {
    const p = proxy<{ a?: number }>({ a: 1 });
    const seen: (number | undefined)[] = [];
    const stop = effect(() => {
      seen.push(p.a);
    });
    delete p.a;
    p.a = 2;
    expect(seen).toEqual([1, undefined, 2]);
    stop();
  });

  test('regression: switching across >100 dynamic keys in a read-only effect within one batch does not throw cycle error', () => {
    const p = proxy<Record<string, number>>({ step: 0 });
    for (let i = 0; i <= 120; i++) p[`k${i}`] = i;
    const steps = Array.from({ length: 121 }, () => signal(false));
    const seen: (number | undefined)[] = [];
    const stops: (() => void)[] = [];
    stops.push(
      effect(() => {
        seen.push(p[`k${p.step}`]);
      }),
    );
    for (let i = 0; i < 120; i++) {
      stops.push(
        effect(() => {
          if (!steps[i]!.get()) return;
          p.step = i + 1;
          steps[i + 1]!.set(true);
        }),
      );
    }
    expect(() => {
      batch(() => {
        steps[0]!.set(true);
      });
    }).not.toThrow();
    expect(seen).toHaveLength(121);
    expect(seen[0]).toBe(0);
    expect(seen[120]).toBe(120);
    for (const stop of stops) stop();
  });
});

describe('a wrapper that answers META', () => {
  // Angular hands out views: a Proxy around state that forwards META. State keeps the state itself.
  const wrap = <T extends object>(value: T): T =>
    new Proxy(value, { get: (target, key) => Reflect.get(target, key, target) });

  test('is stored as the state it wraps, and is found by identity', () => {
    const p = proxy({ n: 1 });
    const wrapper = wrap(p);
    const other = proxy<object[]>([]);
    other.push(wrapper);
    expect(other[0]).toBe(p);
    expect(other.indexOf(wrapper)).toBe(0);
    expect(other.includes(wrapper)).toBe(true);
    const holder = proxy<{ item?: object }>({});
    holder.item = wrapper;
    expect(holder.item).toBe(p);
  });

  test('is not taken for the state when it only has it as its prototype', () => {
    const s = proxy({ a: { n: 1 } });
    const t = proxy<{ c?: object }>({});
    const child = Object.create(s.a) as object;
    t.c = child;
    expect(t.c).toBe(child);
  });
});

test('a key that is read through a proxy of a proxy is followed alone, not the list of keys', () => {
  const list = proxy([{ name: 'a' }] as { name: string }[]);
  // As the Angular package has one: the engine then asks for the descriptor of each key that it gives.
  const view = new Proxy(list, { get: (target, key, receiver) => Reflect.get(target, key, receiver) });
  let runs = 0;
  const stop = effect(() => {
    void view[0];
    runs++;
  });
  list.push({ name: 'b' });
  expect(runs).toBe(1);
  list[0] = { name: 'c' };
  expect(runs).toBe(2);
  list.length = 0;
  expect(runs).toBe(3);
  list.push({ name: 'd' });
  expect(runs).toBe(4);
  stop();
});

test('a descriptor that is asked for by itself follows the keys, as Object.keys does', () => {
  const object = proxy({ a: 1 } as Record<string, number>);
  let runs = 0;
  const stop = effect(() => {
    Object.getOwnPropertyDescriptor(object, 'b');
    runs++;
  });
  object.b = 1;
  expect(runs).toBe(2);
  delete object.b;
  expect(runs).toBe(3);
  stop();
});
