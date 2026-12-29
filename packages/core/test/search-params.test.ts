// @vitest-environment jsdom
// searchParam: state in one parameter of the URL.
import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { effect } from '../src/graph';
import { SearchParam, searchParam } from '../src/reactivity';
import { readParam, writeParam } from '../src/search-params';

const url = () => window.location.pathname + window.location.search + window.location.hash;

beforeEach(() => window.history.replaceState(null, '', '/list'));
afterEach(() => vi.restoreAllMocks());

test('reads and writes the parameter, leaving others alone', () => {
  window.history.replaceState(null, '', '/list?sort=name&page=2#top');
  const page = searchParam('page', { default: 1, parse: Number });
  expect(page.current).toBe(2);
  page.current = 3;
  expect(url()).toBe('/list?sort=name&page=3#top');
  expect(page.current).toBe(3);
});

test('a missing parameter is the default, and the default leaves the URL', () => {
  const page = searchParam('page', { default: 1, parse: Number });
  expect(page.current).toBe(1);
  page.current = 4;
  expect(url()).toBe('/list?page=4');
  page.current = 1;
  expect(url()).toBe('/list');
});

test('strings need no options', () => {
  const sort = searchParam('sort');
  expect(sort.current).toBe('');
  sort.current = 'name';
  expect(url()).toBe('/list?sort=name');
  expectTypeOf(sort).toEqualTypeOf<SearchParam<string>>();
});

test('a parameter that cannot be parsed is the default', () => {
  window.history.replaceState(null, '', '/list?on=maybe');
  const on = searchParam('on', {
    default: false,
    parse: (text) => {
      if (text !== 'true' && text !== 'false') throw new Error('bad');
      return text === 'true';
    },
  });
  expect(on.current).toBe(false);
});

test('serialize, and push for Back', () => {
  const push = vi.spyOn(window.history, 'pushState');
  const replace = vi.spyOn(window.history, 'replaceState');
  const tags = searchParam('tags', {
    default: [] as string[],
    parse: (text) => text.split(','),
    serialize: (value) => value.join(','),
    history: 'push',
  });
  tags.current = ['a', 'b'];
  expect(url()).toBe('/list?tags=a%2Cb');
  expect(push).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalled();
  expect(tags.current).toEqual(['a', 'b']);
  // The same value again adds no entry.
  tags.current = ['a', 'b'];
  expect(push).toHaveBeenCalledTimes(1);
});

test('instances, Back and Forward keep in step, listening only while read', () => {
  const add = vi.spyOn(window, 'addEventListener');
  const a = searchParam('q');
  const b = searchParam('q');
  expect(add).not.toHaveBeenCalledWith('popstate', expect.anything());
  const seen: string[] = [];
  const stop = effect(() => void seen.push(b.current));
  a.current = 'x';
  expect(seen).toEqual(['', 'x']);
  window.history.replaceState(null, '', '/list?q=y');
  window.dispatchEvent(new PopStateEvent('popstate'));
  expect(seen).toEqual(['', 'x', 'y']);
  stop();
  const remove = vi.spyOn(window, 'removeEventListener');
  effect(() => void a.current)();
  expect(remove).toHaveBeenCalledWith('popstate', expect.any(Function));
});

test('helpers', () => {
  expect(readParam('?a=1', 'a', { parse: Number })).toBe(1);
  expect(writeParam('?a=1&b=2', 'a', 5)).toBe('?a=5&b=2');
  expect(writeParam('?a=1', 'a', 0, { default: 0 })).toBe('');
});

test('default: null is kept when missing, removes the parameter on write, and skips serialize', () => {
  expect(readParam('', 'q', { default: null })).toBeNull();
  const serialize = vi.fn((v: string | null) => {
    if (v === null) throw new Error('should not serialize null default');
    return v;
  });
  expect(writeParam('?q=abc', 'q', null, { default: null, serialize })).toBe('');
  expect(serialize).not.toHaveBeenCalled();
  // Writing a non-null value must not serialize the null default, and writing 'null' must be kept.
  expect(writeParam('', 'q', 'abc', { default: null, serialize })).toBe('?q=abc');
  expect(serialize).toHaveBeenCalledTimes(1);
  expect(writeParam('', 'q', 'null', { default: null })).toBe('?q=null');

  const q = searchParam('q', { default: null });
  expectTypeOf(q).toEqualTypeOf<SearchParam<string | null>>();
  expect(q.current).toBeNull();
  q.current = 'abc';
  expect(url()).toBe('/list?q=abc');
  expect(q.current).toBe('abc');
  q.current = null;
  expect(url()).toBe('/list');
  expect(q.current).toBeNull();
});

test('a change to one parameter does not wake the others', () => {
  const page = searchParam('page', { default: 1, parse: Number });
  const sort = searchParam('sort');
  const pageRuns = vi.fn();
  const sortRuns = vi.fn();
  const stopPage = effect(() => void pageRuns(page.current));
  const stopSort = effect(() => void sortRuns(sort.current));
  sort.current = 'name';
  expect(sortRuns).toHaveBeenCalledTimes(2);
  expect(pageRuns).toHaveBeenCalledTimes(1);
  page.current = 2;
  expect(pageRuns).toHaveBeenCalledTimes(2);
  expect(sortRuns).toHaveBeenCalledTimes(2);
  // Back and Forward still wake whichever changed.
  window.history.replaceState(null, '', '/list?sort=date&page=2');
  window.dispatchEvent(new PopStateEvent('popstate'));
  expect(sortRuns).toHaveBeenCalledTimes(3);
  expect(pageRuns).toHaveBeenCalledTimes(2);
  stopPage();
  stopSort();
});

test('sets the parameter on a page whose path begins with two slashes', () => {
  window.history.replaceState(null, '', `${window.location.origin}//other/path?x=1#top`);
  const page = searchParam('page', { default: 1, parse: Number });
  page.current = 2;
  expect(window.location.href).toBe(`${window.location.origin}//other/path?x=1&page=2#top`);
  expect(page.current).toBe(2);
  page.current = 1;
  expect(window.location.href).toBe(`${window.location.origin}//other/path?x=1#top`);
});

describe('with the Navigation API', () => {
  // A stand-in, which jsdom does not have: a browser tells of each change of the history entry while it is made.
  const listeners = new Set<() => void>();
  const tell = () => [...listeners].forEach((fn) => fn());
  const native = { push: window.history.pushState, replace: window.history.replaceState };
  beforeEach(() => {
    (globalThis as { navigation?: unknown }).navigation = {
      addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => void listeners.delete(fn),
    };
    window.history.pushState = (...args) => (native.push.apply(window.history, args), tell());
    window.history.replaceState = (...args) => (native.replace.apply(window.history, args), tell());
  });
  afterEach(() => {
    delete (globalThis as { navigation?: unknown }).navigation;
    delete (window.history as Partial<History>).pushState;
    delete (window.history as Partial<History>).replaceState;
    listeners.clear();
  });
  const tick = () => Promise.resolve();

  test('hears pushState and replaceState of a router or a link, while it is read', async () => {
    const page = searchParam('page', { default: 1, parse: Number });
    const sort = searchParam('sort');
    expect(listeners.size).toBe(0);
    const seen: number[] = [];
    let sorts = 0;
    const stops = [effect(() => void seen.push(page.current)), effect(() => (void sort.current, void sorts++))];
    expect(listeners.size).toBe(2);
    window.history.pushState(null, '', '/list?page=2');
    // A router may change the entry while React commits, where no update is allowed.
    expect(seen).toEqual([1]);
    await tick();
    expect(seen).toEqual([1, 2]);
    window.history.replaceState(null, '', '/list?page=3');
    await tick();
    window.history.pushState(null, '', '/other?page=3');
    await tick();
    expect(seen).toEqual([1, 2, 3]);
    // Only the one that changed wakes its readers, and its own write does so once, and at once.
    page.current = 4;
    expect(seen).toEqual([1, 2, 3, 4]);
    await tick();
    expect(seen).toEqual([1, 2, 3, 4]);
    expect(sorts).toBe(1);
    window.history.pushState(null, '', '/list?page=5');
    stops.forEach((stop) => stop());
    expect(listeners.size).toBe(0);
    await tick();
    expect(seen).toEqual([1, 2, 3, 4]);
  });
});
