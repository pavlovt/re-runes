// entryState follows the history entry, and Vue follows it.
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it } from 'vitest';
import Entry from './sources/Entry.vue';

// Node 26 has its own sessionStorage global, which hides jsdom's.
declare const jsdom: { window: Window };
for (const name of ['localStorage', 'sessionStorage'] as const) {
  Object.defineProperty(globalThis, name, { configurable: true, value: jsdom.window[name] });
}

// A stand-in for the Navigation API, which jsdom does not have.
const listeners = new Set<() => void>();
const api = {
  currentEntry: { key: 'entry-1' } as { key: string },
  addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
};
async function go(key: string) {
  api.currentEntry = { key };
  for (const fn of [...listeners]) fn();
  await Promise.resolve();
  await nextTick();
}

beforeEach(async () => {
  sessionStorage.clear();
  (globalThis as { navigation?: unknown }).navigation = api;
  await go('entry-1');
});

describe('entryState', () => {
  it('shows the value of the entry, and a new entry starts from the first value', async () => {
    const w = mount(Entry);
    await w.get('#note').setValue('typed on one');
    expect(w.get('#shown').text()).toBe('typed on one');
    await Promise.resolve();
    expect(Object.keys(sessionStorage)).toEqual(['re-runes:entry:entry-1:note']);

    await go('entry-2');
    expect(w.get('#shown').text()).toBe('');
    expect((w.get('#note').element as HTMLTextAreaElement).value).toBe('');

    // Back.
    await go('entry-1');
    expect(w.get('#shown').text()).toBe('typed on one');
    expect((w.get('#note').element as HTMLTextAreaElement).value).toBe('typed on one');
  });
});
