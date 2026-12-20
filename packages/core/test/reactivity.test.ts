// What effects and deriveds hear of the reactive built-ins.
import { describe, expect, test } from 'vitest';
import { computed, effect } from '../src/graph';
import { field, frozenSnapshot, isProxy, proxy, setRenderCheck, snapshot } from '../src/proxy';
import {
  ReactiveDate,
  ReactiveMap,
  ReactiveSet,
  ReactiveURL,
  ReactiveURLSearchParams,
} from '../src/reactivity';

/** Runs `read` in an effect and records what it gave, each time. */
function watching<T>(read: () => T): { seen: T[]; stop: () => void } {
  const seen: T[] = [];
  const stop = effect(() => void seen.push(read()));
  return { seen, stop };
}

class Task {
  #done = field<boolean>(this, 'done', false);
  get done() {
    return this.#done.get();
  }
  set done(value) {
    this.#done.set(value);
  }
}

describe('ReactiveMap', () => {
  test('behaves as a Map', () => {
    const map = new ReactiveMap([['a', 1]]);
    expect(map).toBeInstanceOf(Map);
    expect(map.set('b', 2)).toBe(map);
    expect([...map]).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
    expect([...map.keys()]).toEqual(['a', 'b']);
    expect([...map.values()]).toEqual([1, 2]);
    expect(map.size).toBe(2);
    expect(map.delete('a')).toBe(true);
    expect(map.delete('a')).toBe(false);
    map.clear();
    expect(map.size).toBe(0);
  });

  test('a key is heard of alone', () => {
    const map = new ReactiveMap<string, number>();
    const a = watching(() => map.get('a'));
    const hasA = watching(() => map.has('a'));
    map.set('b', 1);
    expect(a.seen).toEqual([undefined]);
    map.set('a', 1);
    map.set('a', 2);
    expect(a.seen).toEqual([undefined, 1, 2]);
    expect(hasA.seen).toEqual([false, true, true]);
    map.delete('a');
    expect(a.seen).toEqual([undefined, 1, 2, undefined]);
    expect(hasA.seen).toEqual([false, true, true, false]);
  });

  test('size and keys hear of members, values of every change', () => {
    const map = new ReactiveMap([['a', 1]]);
    const size = watching(() => map.size);
    const keys = watching(() => [...map.keys()].join());
    const values = watching(() => [...map.values()].join());
    map.set('a', 2);
    expect(size.seen).toEqual([1]);
    expect(keys.seen).toEqual(['a']);
    expect(values.seen).toEqual(['1', '2']);
    map.set('b', 3);
    expect(size.seen).toEqual([1, 2]);
    expect(keys.seen).toEqual(['a', 'a,b']);
    map.clear();
    expect(size.seen).toEqual([1, 2, 0]);
  });

  test('setting what is there already says nothing', () => {
    const map = new ReactiveMap([['a', 1]]);
    const values = watching(() => [...map.values()].join());
    map.set('a', 1);
    map.delete('x');
    expect(values.seen).toEqual(['1']);
  });

  test('a change inside a held instance is a change of the map, until it is removed', () => {
    const task = new Task();
    const map = new ReactiveMap<number, Task>();
    map.set(1, task);
    const done = watching(() => [...map.values()].map((t) => t.done).join());
    task.done = true;
    expect(done.seen).toEqual(['false', 'true']);
    const before = frozenSnapshot(map);
    task.done = false;
    expect(frozenSnapshot(map)).not.toBe(before);
    map.delete(1);
    const after = frozenSnapshot(map);
    task.done = true;
    expect(frozenSnapshot(map)).toBe(after);
  });

  test('an effect may add to what it reads of it', () => {
    const map = new ReactiveMap<string, number>();
    const stop = effect(() => void map.set('size', map.size));
    expect(map.get('size')).toBe(1);
    stop();
  });

  test('prunes unwatched key signals so absent keys can be garbage collected', async () => {
    const map = new ReactiveMap<object, number>();
    const makeRef = () => {
      const key = {};
      const stop = effect(() => void map.get(key));
      stop();
      return new WeakRef(key);
    };
    const ref = makeRef();
    await new Promise((resolve) => setTimeout(resolve, 0));
    (globalThis as { gc?: () => void }).gc?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    (globalThis as { gc?: () => void }).gc?.();
    expect(ref.deref()).toBeUndefined();

    // Regression: computed and effect still see updates after unwatch.
    const c = computed(() => map.get('a' as unknown as object));
    const stop = effect(() => void c.get());
    stop();
    map.set('a' as unknown as object, 42);
    expect(c.get()).toBe(42);
  });
});

describe('ReactiveSet', () => {
  test('behaves as a Set, and is heard of', () => {
    const set = new ReactiveSet(['a']);
    expect(set).toBeInstanceOf(Set);
    const a = watching(() => set.has('b'));
    const all = watching(() => [...set].join());
    const size = watching(() => set.size);
    set.add('a');
    expect(all.seen).toEqual(['a']);
    set.add('b').add('c');
    expect(a.seen).toEqual([false, true]);
    expect(all.seen).toEqual(['a', 'a,b', 'a,b,c']);
    expect(set.delete('b')).toBe(true);
    set.clear();
    expect(a.seen).toEqual([false, true, false]);
    expect(size.seen).toEqual([1, 2, 3, 2, 0]);
    expect([...set.entries()]).toEqual([]);
  });

  test('forEach gives each value', () => {
    const seen: string[] = [];
    new ReactiveSet(['x', 'y']).forEach((value) => seen.push(value));
    expect(seen).toEqual(['x', 'y']);
  });

  // Set algebra methods (isSupersetOf and the rest) exist from Node 22; ReactiveSet wraps them only where they do.
  test.skipIf(!('isSupersetOf' in Set.prototype))('set algebra methods return frozen snapshots and match snapshots during render', () => {
    const item = proxy({ text: 'a' });
    const extra = proxy({ text: 'b' });
    const set = new ReactiveSet([item]) as ReactiveSet<{ text: string }> & {
      isSupersetOf(other: Set<{ text: string }>): boolean;
      isSubsetOf(other: Set<{ text: string }>): boolean;
      isDisjointFrom(other: Set<{ text: string }>): boolean;
      intersection(other: Set<{ text: string }>): Set<{ text: string }>;
      union(other: Set<{ text: string }>): Set<{ text: string }>;
      difference(other: Set<{ text: string }>): Set<{ text: string }>;
      symmetricDifference(other: Set<{ text: string }>): Set<{ text: string }>;
    };
    const snapItem = frozenSnapshot(item);
    const snapExtra = frozenSnapshot(extra);
    setRenderCheck(() => true);
    try {
      expect(set.isSupersetOf(new Set([snapItem]))).toBe(true);
      expect(set.isSubsetOf(new Set([snapItem]))).toBe(true);
      expect(set.isDisjointFrom(new Set([snapItem]))).toBe(false);
      expect([...set.intersection(new Set([snapItem]))]).toEqual([snapItem]);
      expect([...set.union(new Set([extra]))]).toEqual([snapItem, snapExtra]);
      expect([...set.difference(new Set([snapItem]))]).toEqual([]);
      expect([...set.symmetricDifference(new Set([snapItem, extra]))]).toEqual([snapExtra]);
    } finally {
      setRenderCheck(() => false);
    }
  });
});

describe('ReactiveDate', () => {
  test('is a Date that is heard of', () => {
    const date = new ReactiveDate(Date.UTC(2020, 0, 1));
    expect(date).toBeInstanceOf(Date);
    const year = watching(() => date.getUTCFullYear());
    const text = watching(() => `${date.toISOString().slice(0, 4)} ${Number(date) > 0}`);
    date.setUTCFullYear(2021);
    date.setUTCFullYear(2021);
    expect(year.seen).toEqual([2020, 2021]);
    expect(text.seen).toEqual(['2020 true', '2021 true']);
  });
});

describe('ReactiveURL', () => {
  test('is a URL whose parts are heard of', () => {
    const url = new ReactiveURL('/a?page=1', 'https://example.com');
    expect(url).toBeInstanceOf(URL);
    const href = watching(() => url.href);
    const page = watching(() => url.searchParams.get('page'));
    url.pathname = '/b';
    expect(href.seen.at(-1)).toBe('https://example.com/b?page=1');
    url.searchParams.set('page', '2');
    expect(url.search).toBe('?page=2');
    expect(href.seen.at(-1)).toBe('https://example.com/b?page=2');
    url.search = '?page=3&q=x';
    expect(page.seen).toEqual(['1', '2', '3']);
    url.href = 'https://example.com/';
    expect(page.seen.at(-1)).toBe(null);
    expect(url.searchParams.size).toBe(0);
    expect(`${url}`).toBe('https://example.com/');
    expect(JSON.stringify(url)).toBe('"https://example.com/"');
  });

  test('ReactiveURLSearchParams works alone', () => {
    const params = new ReactiveURLSearchParams('a=1');
    const text = watching(() => params.toString());
    params.append('b', '2');
    params.delete('a');
    params.delete('a');
    params.sort();
    expect(text.seen).toEqual(['a=1', 'a=1&b=2', 'b=2']);
    expect([...params.keys()]).toEqual(['b']);
    expect(params.getAll('b')).toEqual(['2']);
    expect(params.has('b')).toBe(true);
  });
});

describe('together with state', () => {
  test('an object that holds one changes with it', () => {
    const store = proxy({ ids: new ReactiveSet<number>() });
    const before = frozenSnapshot(store);
    store.ids.add(1);
    expect(frozenSnapshot(store)).not.toBe(before);
  });

  test('a derived over one is recomputed', () => {
    const set = new ReactiveSet<number>();
    const count = computed(() => set.size);
    expect(count.get()).toBe(0);
    set.add(1);
    expect(count.get()).toBe(1);
  });

  test('snapshot gives plain copies', () => {
    const task = new Task();
    const value = proxy({
      map: new ReactiveMap([['t', task]]),
      set: new ReactiveSet([task]),
      date: new ReactiveDate(0),
      url: new ReactiveURL('https://example.com/'),
      params: new ReactiveURLSearchParams('a=1'),
    });
    const copy = snapshot(value);
    expect(Object.getPrototypeOf(copy.map)).toBe(Map.prototype);
    expect(copy.map.get('t')).toEqual({ done: false });
    expect(Object.getPrototypeOf(copy.set)).toBe(Set.prototype);
    expect([...copy.set]).toEqual([{ done: false }]);
    expect(Object.getPrototypeOf(copy.date)).toBe(Date.prototype);
    expect(copy.date.getTime()).toBe(0);
    expect(Object.getPrototypeOf(copy.url)).toBe(URL.prototype);
    expect(copy.url.href).toBe('https://example.com/');
    expect(JSON.stringify(copy.url)).toBe('"https://example.com/"');
    expect(Object.getPrototypeOf(copy.params)).toBe(URLSearchParams.prototype);
  });

  test('a snapshot from render stands for its state as a key', () => {
    const todos = proxy([{ text: 'a' }, { text: 'b' }]);
    const selected = new ReactiveSet<{ text: string }>();
    const notes = new ReactiveMap<{ text: string }, string>();
    const shown = frozenSnapshot(todos)[0]!;
    selected.add(shown);
    notes.set(shown, 'note');
    // The item changes, so render now shows another snapshot of it.
    todos[0]!.text = 'A';
    const now = frozenSnapshot(todos)[0]!;
    expect(now).not.toBe(shown);
    expect([selected.has(now), selected.has(todos[0]!), notes.get(now)]).toEqual([true, true, 'note']);
    expect(selected.delete(shown)).toBe(true);
    expect(selected.size).toBe(0);
  });

  test('a map that holds itself can be copied', () => {
    const map = new ReactiveMap<string, unknown>();
    map.set('self', map);
    const copy = snapshot(map) as Map<string, unknown>;
    expect(copy.get('self')).toBe(copy);
  });

  test('snapshot tracks reactive built-ins in effects', () => {
    const map = new ReactiveMap([['a', 1]]);
    const mapSeen: number[] = [];
    const stopMap = effect(() => void mapSeen.push(snapshot(map).get('a')!));
    map.set('a', 2);
    expect(mapSeen).toEqual([1, 2]);
    stopMap();

    const set = new ReactiveSet(['a']);
    const setSizes: number[] = [];
    const stopSet = effect(() => void setSizes.push(snapshot(set).size));
    set.add('b');
    expect(setSizes).toEqual([1, 2]);
    stopSet();

    const date = new ReactiveDate(0);
    const times: number[] = [];
    const stopDate = effect(() => void times.push(snapshot(date).getTime()));
    date.setTime(100);
    expect(times).toEqual([0, 100]);
    stopDate();

    const params = new ReactiveURLSearchParams('a=1');
    const qs: string[] = [];
    const stopParams = effect(() => void qs.push(snapshot(params).toString()));
    params.append('b', '2');
    expect(qs).toEqual(['a=1', 'a=1&b=2']);
    stopParams();
  });

  test('snapshot unwraps proxy keys in ReactiveMap', () => {
    const key = proxy({ id: 1 });
    const val = proxy({ label: 'a' });
    const map = new ReactiveMap([[key, val]]);
    const copy = snapshot(map);
    const [[copiedKey, copiedVal]] = [...copy.entries()] as [[{ id: number }, { label: string }]];
    expect(isProxy(copiedKey)).toBe(false);
    expect(copiedKey).toEqual({ id: 1 });
    expect(isProxy(copiedVal)).toBe(false);
    expect(copiedVal).toEqual({ label: 'a' });
  });
});
