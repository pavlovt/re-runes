// @vitest-environment jsdom
// entryState: state tied to the current history entry.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { effect } from '../src/graph';

// A stand-in for the Navigation API, which jsdom does not have.
const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const api = {
    currentEntry: { key: 'entry-1' } as { key: string } | null,
    addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
  };
  // Node 26 has its own localStorage and sessionStorage globals, which hide jsdom's.
  return {
    api,
    /** Moves to another entry; the state follows in a microtask. */
    async go(key: string) {
      api.currentEntry = { key };
      for (const fn of [...listeners]) fn();
      await Promise.resolve();
    },
    install: (value: unknown) => ((globalThis as { navigation?: unknown }).navigation = value),
  };
});

import { entryState } from '../src/reactivity';

declare const jsdom: { window: Window };
for (const name of ['localStorage', 'sessionStorage'] as const) {
  Object.defineProperty(globalThis, name, { configurable: true, value: jsdom.window[name] });
}

const tick = () => new Promise<void>((resolve) => queueMicrotask(resolve));
const keys = () => Object.keys(window.sessionStorage).sort();

beforeEach(async () => {
  window.sessionStorage.clear();
  nav.install(nav.api);
  await nav.go('entry-1');
});

describe('with the Navigation API', () => {
  test('keeps the value for each entry, and starts a new entry from initial', async () => {
    const draft = entryState('draft', { text: '' });
    draft.current.text = 'typed on one';
    await tick();
    expect(keys()).toEqual(['re-runes:entry:entry-1:draft']);

    await nav.go('entry-2');
    expect(draft.current).toEqual({ text: '' });
    draft.current.text = 'typed on two';
    await tick();

    // Back, and Forward.
    await nav.go('entry-1');
    expect(draft.current).toEqual({ text: 'typed on one' });
    await nav.go('entry-2');
    expect(draft.current).toEqual({ text: 'typed on two' });
  });

  test('a new instance, as after a reload or a remount, reads the entry back', async () => {
    const first = entryState('draft', '');
    first.current = 'kept';
    await tick();
    const again = entryState('draft', '');
    expect(again.current).toBe('kept');
    // Another name is another value.
    expect(entryState('other', 'x').current).toBe('x');
  });

  test('a change after moving does not land under the old entry', async () => {
    const draft = entryState('draft', '');
    draft.current = 'one';
    await tick();
    await nav.go('entry-2');
    await tick();
    // Nothing stored for entry 2 until the value differs from initial.
    expect(keys()).toEqual(['re-runes:entry:entry-1:draft']);
    expect(window.sessionStorage.getItem('re-runes:entry:entry-1:draft')).toBe('"one"');
  });

  test('effects follow the move', async () => {
    const draft = entryState('draft', 'start');
    const seen: string[] = [];
    const stop = effect(() => void seen.push(draft.current));
    draft.current = 'one';
    await nav.go('entry-2');
    await nav.go('entry-1');
    expect(seen).toEqual(['start', 'one', 'start', 'one']);
    stop();
  });

  test('an instance that is gone does not stay in the list of followed ones', async () => {
    // Only that moving entries keeps working after instances were made and dropped.
    for (let i = 0; i < 20; i++) entryState(`n${i}`, i);
    await expect(nav.go('entry-3')).resolves.toBeUndefined();
  });

  test('synchronous read and write right after navigation use the new entry', async () => {
    const draft = entryState('draft', '');
    draft.current = 'one';
    await tick();

    // Move to entry-2 without waiting for the currententrychange microtask.
    nav.api.currentEntry = { key: 'entry-2' };
    expect(draft.current).toBe('');

    // Move to entry-3 and write synchronously before the microtask reloads.
    nav.api.currentEntry = { key: 'entry-3' };
    draft.current = 'three';
    await tick();

    expect(window.sessionStorage.getItem('re-runes:entry:entry-1:draft')).toBe('"one"');
    expect(window.sessionStorage.getItem('re-runes:entry:entry-2:draft')).toBeNull();
    expect(window.sessionStorage.getItem('re-runes:entry:entry-3:draft')).toBe('"three"');
  });

  test('pre-navigation write flushes once to the old entry and is not re-written after reload', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const draft = entryState('draft', '');
    draft.current = 'unsaved';
    // Navigate immediately before the write microtask runs.
    await nav.go('entry-2');
    await tick();

    expect(window.sessionStorage.getItem('re-runes:entry:entry-1:draft')).toBe('"unsaved"');
    expect(window.sessionStorage.getItem('re-runes:entry:entry-2:draft')).toBeNull();
    expect(setItem).toHaveBeenCalledTimes(1);
    setItem.mockRestore();
  });
});

describe('without it', () => {
  test('plain state that is not kept', async () => {
    nav.install(undefined);
    const draft = entryState('draft', '');
    draft.current = 'typed';
    await tick();
    expect(draft.current).toBe('typed');
    expect(keys()).toEqual([]);
  });

  test('a browser that has the API but no entry yet', async () => {
    nav.api.currentEntry = null;
    const draft = entryState('draft', '');
    draft.current = 'typed';
    await tick();
    expect(draft.current).toBe('typed');
    expect(keys()).toEqual([]);
  });
});
