// @vitest-environment jsdom
// persisted: state kept in web storage, written on change and read from other tabs.
import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { effect } from '../src/graph';
import { setHydrating } from '../src/hydration';
import { proxyVersion } from '../src/proxy';
import { Persisted, persisted } from '../src/reactivity';

/** What another tab does: writes storage, and this tab hears of it. */
function otherTab(key: string | null, value: string | null, storage: Storage = window.localStorage) {
  if (key !== null) {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  } else storage.clear();
  window.dispatchEvent(new StorageEvent('storage', { key, newValue: value, storageArea: storage }));
}

// Node 26 has its own localStorage global, which hides jsdom's.
declare const jsdom: { window: Window };
for (const name of ['localStorage', 'sessionStorage'] as const) {
  Object.defineProperty(globalThis, name, { configurable: true, value: jsdom.window[name] });
}

const tick = () => new Promise<void>((resolve) => queueMicrotask(resolve));

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

afterEach(() => {
  setHydrating(false);
  vi.restoreAllMocks();
});

test('starts from initial, and writes each change once', async () => {
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  const prefs = persisted('prefs', { theme: 'light', sizes: [1] });
  expect(prefs.current).toEqual({ theme: 'light', sizes: [1] });
  // Nothing changed, so nothing is written.
  await tick();
  expect(setItem).not.toHaveBeenCalled();

  prefs.current.theme = 'dark';
  prefs.current.sizes.push(2);
  await tick();
  expect(setItem).toHaveBeenCalledTimes(1);
  expect(JSON.parse(window.localStorage.getItem('prefs')!)).toEqual({ theme: 'dark', sizes: [1, 2] });

  prefs.current = { theme: 'blue', sizes: [] };
  await tick();
  expect(JSON.parse(window.localStorage.getItem('prefs')!)).toEqual({ theme: 'blue', sizes: [] });
});

test('reads what was stored', () => {
  window.localStorage.setItem('count', '5');
  const count = persisted('count', 0);
  expect(count.current).toBe(5);
});

test('initial is copied, not changed', async () => {
  const initial = { n: 1 };
  const a = persisted('a', initial);
  a.current.n = 2;
  await tick();
  expect(initial).toEqual({ n: 1 });
  // Removed in another tab: back to initial.
  const seen: number[] = [];
  const stop = effect(() => void seen.push(a.current.n));
  otherTab('a', null);
  expect(a.current).toEqual({ n: 1 });
  expect(seen).toEqual([2, 1]);
  stop();
});

test('follows other tabs while something listens', () => {
  const add = vi.spyOn(window, 'addEventListener');
  const count = persisted('count', 0);
  expect(add).not.toHaveBeenCalledWith('storage', expect.anything());

  const seen: number[] = [];
  const stop = effect(() => void seen.push(count.current));
  expect(add).toHaveBeenCalledWith('storage', expect.any(Function));
  otherTab('count', '3');
  expect(seen).toEqual([0, 3]);
  // Another key, or the same key in the other storage, is not ours.
  otherTab('other', '4');
  otherTab('count', '9', window.sessionStorage);
  expect(seen).toEqual([0, 3]);
  // clear() in another tab.
  otherTab(null, null);
  expect(seen).toEqual([0, 3, 0]);
  stop();

  // Written while nothing listened: read when listening starts again.
  window.localStorage.setItem('count', '7');
  const again: number[] = [];
  const stopAgain = effect(() => void again.push(count.current));
  expect(again.at(-1)).toBe(7);
  stopAgain();
});

test('a change from another tab is not written back', async () => {
  const count = persisted('count', 0);
  const stop = effect(() => void count.current);
  otherTab('count', '3');
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  await tick();
  expect(setItem).not.toHaveBeenCalled();
  stop();
});

test('sessionStorage', async () => {
  const draft = persisted('draft', '', { storage: 'session' });
  draft.current = 'hello';
  await tick();
  expect(window.sessionStorage.getItem('draft')).toBe('"hello"');
  expect(window.localStorage.getItem('draft')).toBeNull();
});

test('serialize and deserialize', async () => {
  window.localStorage.setItem('when', '1000');
  const when = persisted('when', new Date(0), {
    serialize: (date) => String((date as Date).getTime()),
    deserialize: (text) => new Date(Number(text)),
  });
  expect(when.current.getTime()).toBe(1000);
  when.current = new Date(2000);
  await tick();
  expect(window.localStorage.getItem('when')).toBe('2000');
});

test('bad stored data gives initial, with a warning', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  window.localStorage.setItem('broken', '{not json');
  const broken = persisted('broken', { ok: true });
  expect(broken.current).toEqual({ ok: true });
  expect(warn).toHaveBeenCalledWith(expect.stringMatching(/re-runes: persisted state "broken" could not be read/));
  // Left alone until the next change.
  await tick();
  expect(window.localStorage.getItem('broken')).toBe('{not json');
  broken.current.ok = false;
  await tick();
  expect(window.localStorage.getItem('broken')).toBe('{"ok":false}');
});

test('a full storage warns and keeps the value', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('QuotaExceededError');
  });
  const big = persisted('big', 0);
  big.current = 1;
  await tick();
  expect(big.current).toBe(1);
  expect(warn).toHaveBeenCalledWith(expect.stringMatching(/"big" could not be stored/));
});

test('a version is stored with the value, and older ones migrated', async () => {
  // Stored before versions were used: version 0.
  window.localStorage.setItem('user', '"Ann"');
  const user = persisted('user', { name: '' }, {
    version: 1,
    migrate: (value, version) => {
      expect(version).toBe(0);
      return { name: value as string };
    },
  });
  expect(user.current).toEqual({ name: 'Ann' });
  // The migrated value is stored with its version.
  await tick();
  expect(JSON.parse(window.localStorage.getItem('user')!)).toEqual({ version: 1, value: { name: 'Ann' } });

  // The same version is read as it is.
  const again = persisted('user', { name: '' }, { version: 1 });
  expect(again.current).toEqual({ name: 'Ann' });
});

test('another version without migrate gives initial, with a warning', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  window.localStorage.setItem('user', JSON.stringify({ version: 1, value: 'Ann' }));
  const user = persisted('user', 'nobody', { version: 2 });
  expect(user.current).toBe('nobody');
  expect(warn).toHaveBeenCalledWith(expect.stringMatching(/version 1, and there is no migrate to version 2/));
  // What another version of the app stored is kept until the value changes.
  await tick();
  expect(window.localStorage.getItem('user')).toBe(JSON.stringify({ version: 1, value: 'Ann' }));
});

test('multi-subscriber hydration notifies without re-running start', () => {
  window.localStorage.setItem('theme', '"dark"');
  const add = vi.spyOn(window, 'addEventListener');
  const theme = persisted('theme', 'light');

  const seen1: string[] = [];
  const stop1 = effect(() => void seen1.push(theme.current));
  expect(seen1).toEqual(['dark']);
  const addsAfterFirst = add.mock.calls.filter(([t]) => t === 'storage').length;
  expect(addsAfterFirst).toBe(1);

  setHydrating(true);
  expect(theme.current).toBe('light');
  setHydrating(false);

  const version = proxyVersion(theme)!;
  const before = version.peek();
  const seen2: string[] = [];
  const stop2 = effect(() => void seen2.push(theme.current));
  expect(add.mock.calls.filter(([t]) => t === 'storage').length).toBe(1);
  expect(version.peek()).toBeGreaterThan(before);
  expect(seen2.at(-1)).toBe('dark');

  stop1();
  stop2();
});

test('attaching while hydrating keeps fallback flag until a non-hydrating attach', () => {
  window.localStorage.setItem('theme', '"dark"');
  const theme = persisted('theme', 'light');

  setHydrating(true);
  const seen1: string[] = [];
  const stop1 = effect(() => void seen1.push(theme.current));
  expect(seen1).toEqual(['light']);
  setHydrating(false);

  const seen2: string[] = [];
  const stop2 = effect(() => void seen2.push(theme.current));
  expect(seen1.at(-1)).toBe('dark');
  expect(seen2.at(-1)).toBe('dark');

  stop1();
  stop2();
});

test('undefined initial and assigning undefined removes the key without breaking unreadable data', async () => {
  const opt = persisted<string | undefined>('opt', undefined);
  expect(opt.current).toBeUndefined();
  opt.current = 'hi';
  await tick();
  expect(window.localStorage.getItem('opt')).toBe('"hi"');

  opt.current = undefined;
  await tick();
  expect(window.localStorage.getItem('opt')).toBeNull();
  expect(persisted<string | undefined>('opt', undefined).current).toBeUndefined();

  // Broken stored text with initial: undefined is preserved until changed.
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  window.localStorage.setItem('broken-undef', '"ok"');
  const broken = persisted<string | undefined>('broken-undef', undefined);
  const stop = effect(() => void broken.current);
  otherTab('broken-undef', '{not json');
  await tick();
  expect(broken.current).toBeUndefined();
  expect(window.localStorage.getItem('broken-undef')).toBe('{not json');
  stop();
  warn.mockRestore();
});

test('versioned persisted with undefined value reads back without version warning', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const vopt = persisted<string | undefined>('vopt', 'start', { version: 1 });
  vopt.current = undefined;
  await tick();
  expect(window.localStorage.getItem('vopt')).toBe('{"version":1}');

  const reloaded = persisted<string | undefined>('vopt', 'start', { version: 1 });
  expect(reloaded.current).toBeUndefined();
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

test('two persisted with one key hear each other, as from a storage event', async () => {
  const first = persisted('shared', { n: 0 });
  const second = persisted('shared', { n: 0 });
  const seen: number[] = [];
  const stop = effect(() => void seen.push(second.current.n));

  first.current.n = 5;
  await tick();
  expect(JSON.parse(window.localStorage.getItem('shared')!)).toEqual({ n: 5 });
  expect(second.current.n).toBe(5);
  expect(seen).toEqual([0, 5]);
  // Separate objects, as their initial and options may differ.
  expect(second).not.toBe(first);
  stop();
});

test('neither of two persisted with one key overwrites the other\'s newer value', async () => {
  const first = persisted('pair', { a: 0, b: 0 });
  const second = persisted('pair', { a: 0, b: 0 });

  first.current.a = 1;
  await tick();
  second.current.b = 2;
  await tick();
  expect(JSON.parse(window.localStorage.getItem('pair')!)).toEqual({ a: 1, b: 2 });
  expect(first.current).toEqual({ a: 1, b: 2 });
});

test('a removed key reaches the other persisted with the same key', async () => {
  const first = persisted<number | undefined>('gone', 4);
  const second = persisted<number | undefined>('gone', 4);
  first.current = 6;
  await tick();
  expect(second.current).toBe(6);
  first.current = undefined;
  await tick();
  expect(window.localStorage.getItem('gone')).toBeNull();
  expect(second.current).toBe(4);
});

test('two persisted with one key that change in the same turn end with the value that is flushed first', async () => {
  const first = persisted('same-turn', 0);
  const second = persisted('same-turn', 0);
  first.current = 1;
  second.current = 2;
  await tick();
  expect(window.localStorage.getItem('same-turn')).toBe('1');
  expect(first.current).toBe(1);
  expect(second.current).toBe(1);
});

test('two persisted with one key and different formats write once and settle', async () => {
  const real = Storage.prototype.setItem;
  let calls = 0;
  const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k, v) {
    // A cap, so that a loop ends the test instead of the page.
    if (++calls > 50) throw new Error('loop');
    real.call(this, k, v);
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const plain = persisted('formats', { n: 0 });
  const pretty = persisted('formats', { n: 0 }, { serialize: (value) => JSON.stringify(value, null, 2) });
  plain.current.n = 1;
  // Timers run only if the microtasks end.
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(setItem).toHaveBeenCalledTimes(1);
  expect(pretty.current.n).toBe(1);
  expect(window.localStorage.getItem('formats')).toBe('{"n":1}');
});

test('a persisted whose key changed hears the new key and no longer the old one', async () => {
  let key = 'one';
  const moving = new Persisted((() => key) as unknown as string, 0);
  const old = persisted('one', 0);
  const next = persisted('two', 0);
  key = 'two';
  moving._reload();
  next.current = 8;
  await tick();
  expect(moving.current).toBe(8);
  old.current = 9;
  await tick();
  expect(moving.current).toBe(8);
  expect(window.localStorage.getItem('two')).toBe('8');
});

test('persisted with another key or another storage do not hear each other', async () => {
  const local = persisted('mixed', 0);
  const session = persisted('mixed', 0, { storage: 'session' });
  const other = persisted('mixed-other', 0);
  local.current = 3;
  await tick();
  expect(session.current).toBe(0);
  expect(other.current).toBe(0);
  expect(window.sessionStorage.getItem('mixed')).toBeNull();
});

test('types', () => {
  expectTypeOf(persisted('n', 0)).toEqualTypeOf<Persisted<number>>();
  expectTypeOf(persisted('n', 0).current).toEqualTypeOf<number>();
  expectTypeOf(new Persisted('t', { a: [''] }).current.a).toEqualTypeOf<string[]>();
  // @ts-expect-error not a storage
  persisted('n', 0, { storage: 'cookie' });
});

describe('a storage of the app’s own', () => {
  const own = () => {
    const kept = new Map<string, string>();
    return {
      kept,
      getItem: vi.fn((key: string) => kept.get(key) ?? null),
      setItem: (key: string, text: string) => void kept.set(key, text),
      removeItem: (key: string) => void kept.delete(key),
    };
  };

  test('is read, written and emptied', async () => {
    const storage = own();
    storage.kept.set('a', '"kept"');
    const state = persisted<string | undefined>('a', 'initial', { storage });
    expect(state.current).toBe('kept');
    state.current = 'next';
    await tick();
    expect(storage.kept.get('a')).toBe('"next"');
    state.current = undefined;
    await tick();
    expect(storage.kept.has('a')).toBe(false);
    expect(window.localStorage.length).toBe(0);
  });

  test('two with the same object hear each other, and a `storage` event of the browser is not theirs', async () => {
    const storage = own();
    const [one, two] = [persisted('a', 1, { storage }), persisted('a', 1, { storage })];
    const other = persisted('a', 1, { storage: own() });
    const stop = effect(() => void [one.current, two.current]);
    one.current = 2;
    await tick();
    expect([two.current, other.current]).toEqual([2, 1]);
    otherTab('a', '9');
    expect(one.current).toBe(2);
    stop();
  });

  test('one that throws, or has `undefined` for nothing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const full = { getItem: () => undefined as unknown as null, removeItem() {}, setItem: () => { throw new Error('full'); } };
    const state = persisted('a', 1, { storage: full });
    state.current = 2;
    await tick();
    expect(state.current).toBe(2);
    expect(warn.mock.calls[0]![0]).toContain('"a" could not be stored (Error: full)');
  });
});

describe('`tabs: false`', () => {
  test('storage that was cleared is empty for the next one, though the one before is still in memory', async () => {
    const before = persisted('draft', '', { tabs: false });
    const stop = effect(() => void before.current);
    before.current = 'secret of A';
    await tick();
    stop();
    window.localStorage.clear();
    expect(persisted('draft', '', { tabs: false }).current).toBe('');
    expect(before.current).toBe('secret of A');
  });

  test('keeps its value while another tab writes, also when its first reader comes after that', async () => {
    const draft = persisted('draft', 'a', { tabs: false });
    otherTab('draft', '"early"');
    expect(draft.current).toBe('a');
    const stop = effect(() => void draft.current);
    expect(draft.current).toBe('a');
    otherTab('draft', '"other"');
    expect(draft.current).toBe('a');
    stop();
    draft.current = 'b';
    await tick();
    expect(window.localStorage.getItem('draft')).toBe('"b"');
  });

  test('two in one page hear each other, and a later one starts as the page has it', async () => {
    const one = persisted('draft', 'a', { tabs: false });
    const two = persisted('draft', 'a', { tabs: false });
    one.current = 'b';
    await tick();
    expect(two.current).toBe('b');
    otherTab('draft', '"other"');
    expect(persisted('draft', 'a', { tabs: false }).current).toBe('b');
    expect(persisted('draft', 'a').current).toBe('other');
  });
});

describe('flush()', () => {
  test('writes the change now, and not once more later', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const state = persisted('a', { n: 0 });
    state.current.n = 1;
    expect(window.localStorage.getItem('a')).toBeNull();
    state.flush();
    expect(window.localStorage.getItem('a')).toBe('{"n":1}');
    state.flush();
    await tick();
    expect(setItem).toHaveBeenCalledTimes(1);
    state.current.n = 2;
    await tick();
    expect(window.localStorage.getItem('a')).toBe('{"n":2}');
  });

  test('U-8: does not store a value that equals `initial` where nothing is stored', () => {
    const state = persisted('a', 'x');
    state.current = 'x';
    state.flush();
    expect(window.localStorage.getItem('a')).toBeNull();
    state.current = 'y';
    state.flush();
    state.current = 'x';
    state.flush();
    expect(window.localStorage.getItem('a')).toBe('"x"');
  });
});
