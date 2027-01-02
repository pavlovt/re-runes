import { ApplicationRef, computed, signal as signalOf, createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import {
  MediaQuery,
  ReactiveDate,
  ReactiveMap,
  ReactiveSet,
  ReactiveURL,
  ReactiveURLSearchParams,
  createSubscriber,
  entryState,
  persisted,
  resource,
  searchParam,
} from '../src/reactivity.ts';
import { innerWidth } from '../src/window.ts';
import { provideRunes } from '../src/index.ts';

// Node 26 has its own localStorage global, which hides jsdom's.
declare const jsdom: { window: Window };
for (const name of ['localStorage', 'sessionStorage'] as const) {
  Object.defineProperty(globalThis, name, { configurable: true, value: jsdom.window[name] });
}

let matches = false;
const listeners = new Set<() => void>();
const media = {
  get matches() {
    return matches;
  },
  addEventListener: (_: string, fn: () => void) => listeners.add(fn),
  removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
};

beforeEach(() => {
  matches = false;
  listeners.clear();
  localStorage.clear();
  window.matchMedia = (() => media) as unknown as typeof window.matchMedia;
  history.replaceState(null, '', '/');
});
afterEach(() => vi.restoreAllMocks());

const inContext = <T>(fn: () => T): T => TestBed.runInInjectionContext(fn);
// What a change gives after the core's effects have run.
const settle = () => Promise.resolve();

describe('reactive built-ins from @re-runes/angular/reactivity', () => {
  // Libraries compare constructors to tell what kind of value they have.
  it('give their own class as the constructor, and a Date takes what `new Date` takes', () => {
    expect(new ReactiveDate().constructor).toBe(ReactiveDate);
    expect(new ReactiveDate(2024, 0).getFullYear()).toBe(2024);
  });

  it('follows ReactiveMap and ReactiveSet', async () => {
    const map = new ReactiveMap<string, number>([['a', 1]]);
    const set = new ReactiveSet<number>([1]);
    const view = inContext(() => computed(() => `${[...map.keys()].join()}:${(map.get('a') ?? 0) * 2}:${set.size}`));
    expect(view()).toBe('a:2:1');
    map.set('b', 5);
    map.set('a', 10);
    set.add(2);
    expect(view()).toBe('a,b:20:2');
    map.delete('a');
    set.clear();
    expect(view()).toBe('b:0:0');
  });

  it('follows ReactiveDate, ReactiveURL and ReactiveURLSearchParams', () => {
    const date = new ReactiveDate(0);
    const url = new ReactiveURL('https://example.com/p?x=1');
    const params = new ReactiveURLSearchParams('q=1');
    const view = inContext(() => computed(() => `${date.getTime()}|${url.href}|${url.searchParams.get('x')}|${params.toString()}`));
    expect(view()).toBe('0|https://example.com/p?x=1|1|q=1');
    date.setTime(1000);
    url.searchParams.set('x', '2');
    params.append('r', '2');
    expect(view()).toBe('1000|https://example.com/p?x=2|2|q=1&r=2');
    url.pathname = '/q';
    expect(view()).toBe('1000|https://example.com/q?x=2|2|q=1&r=2');
    expect(date).toBeInstanceOf(Date);
  });

  it('follows MediaQuery, and lets go of its listener when the injector goes', async () => {
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const wide = runInInjectionContext(injector, () => new MediaQuery('(min-width: 600px)'));
    const view = runInInjectionContext(injector, () => computed(() => wide.current));
    expect(view()).toBe(false);
    expect(listeners.size).toBe(1);
    matches = true;
    listeners.forEach((fn) => fn());
    await settle();
    expect(view()).toBe(true);
    injector.destroy();
    expect(listeners.size).toBe(0);
  });

  it('follows entryState from one history entry to another', async () => {
    const listeners = new Set<() => void>();
    const api = {
      currentEntry: { key: 'entry-1' },
      addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
    };
    (globalThis as { navigation?: unknown }).navigation = api;
    sessionStorage.clear();
    const go = async (key: string) => {
      api.currentEntry = { key };
      for (const fn of [...listeners]) fn();
      await Promise.resolve();
      await settle();
    };
    try {
      const note = entryState('note', '');
      const view = inContext(() => computed(() => note.current));
      expect(view()).toBe('');
      note.current = 'typed on one';
      await settle();
      expect(view()).toBe('typed on one');
      expect(Object.keys(sessionStorage)).toEqual(['re-runes:entry:entry-1:note']);
      await go('entry-2');
      expect(view()).toBe('');
      await go('entry-1');
      expect(view()).toBe('typed on one');
    } finally {
      delete (globalThis as { navigation?: unknown }).navigation;
    }
  });

  it('follows persisted state and writes it to storage', async () => {
    localStorage.setItem('re-runes-test', JSON.stringify({ n: 7 }));
    const saved = persisted('re-runes-test', { n: 1 });
    const view = inContext(() => computed(() => saved.current.n));
    expect(view()).toBe(7);
    saved.current.n = 8;
    await settle();
    expect(view()).toBe(8);
    expect(JSON.parse(localStorage.getItem('re-runes-test')!)).toEqual({ n: 8 });
    saved.current.n = 9;
    saved.flush();
    expect(JSON.parse(localStorage.getItem('re-runes-test')!)).toEqual({ n: 9 });
  });

  it('follows a resource: loading, then data', async () => {
    let answer!: (value: string) => void;
    const data = resource(
      () => 'a',
      (arg) => new Promise<string>((resolve) => (answer = (value) => resolve(arg + value))),
    );
    const view = inContext(() => computed(() => `${data.loading ? 'loading' : 'done'}:${data.current ?? '-'}`));
    expect(view()).toBe('loading:-');
    answer('1');
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(view()).toBe('done:a1');
    expect(data.dehydrate()).toEqual({ key: '"a"', data: 'a1' });
  });

  it('follows a source that reads signals', async () => {
    const id = signalOf('a');
    const asked: string[] = [];
    const data = resource(
      () => id(),
      (value) => {
        asked.push(value);
        return Promise.resolve(value.toUpperCase());
      },
    );
    const view = inContext(() => computed(() => `${data.loading ? 'loading' : 'done'}:${data.current ?? '-'}`));
    expect(view()).toBe('loading:-');
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(view()).toBe('done:A');
    id.set('b');
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(view()).toBe('done:B');
    expect(asked).toEqual(['a', 'b']);
  });

  it('types: current is T with initial, T | undefined without', () => {
    const withInitial = resource(() => 1, () => Promise.resolve('x'), { initial: 'y' });
    expectTypeOf(withInitial.current).toEqualTypeOf<string>();
    const without = resource(() => 1, () => Promise.resolve('x'));
    expectTypeOf(without.current).toEqualTypeOf<string | undefined>();
    const aloneInitial = resource(() => Promise.resolve(1), { initial: 0 });
    expectTypeOf(aloneInitial.current).toEqualTypeOf<number>();
    const alone = resource(() => Promise.resolve(1));
    expectTypeOf(alone.current).toEqualTypeOf<number | undefined>();
  });

  it('clear is a method, not a read: it drops the data of a user', async () => {
    const user = signalOf<string | undefined>('ann');
    const asked: string[] = [];
    const data = resource(
      () => user(),
      (name) => {
        asked.push(name);
        return Promise.resolve(`${name}'s orders`);
      },
      { staleTime: Infinity },
    );
    const view = inContext(() => computed(() => data.current ?? '-'));
    view();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(view()).toBe("ann's orders");

    user.set(undefined);
    data.clear();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(view()).toBe('-');
    user.set('ann');
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(view()).toBe("ann's orders");
    expect(asked).toEqual(['ann', 'ann']);
  });

  it('a fetcher alone does not follow the signals it reads, and warns in development', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const page = signalOf(1);
    const asked: number[] = [];
    const data = resource(
      () => {
        asked.push(page());
        return Promise.resolve(String(page()));
      },
      { name: 'pages' },
    );
    let runs = 0;
    const view = inContext(() => computed(() => (runs++, data.current ?? '-')));
    view();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(view()).toBe('1');
    const before = runs;

    page.set(2);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(asked).toEqual([1]);
    // The computed that started the fetcher does not follow what the fetcher read.
    expect(view()).toBe('1');
    expect(runs).toBe(before);
    const warned = () => warn.mock.calls.filter((call) => String(call[0]).includes('pages')).length;
    expect(warned()).toBe(1);

    await data.refetch();
    expect(asked).toEqual([1, 2]);
    expect(warned()).toBe(1);
  });

  it('stops following the source when the injection context is destroyed', async () => {
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const id = signalOf('a');
    const asked: string[] = [];
    const data = runInInjectionContext(injector, () =>
      resource(
        () => id(),
        (value) => {
          asked.push(value);
          return Promise.resolve(value);
        },
      ),
    );
    const view = runInInjectionContext(injector, () => computed(() => data.current ?? '-'));
    view();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(asked).toEqual(['a']);
    injector.destroy();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    id.set('b');
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(asked).toEqual(['a']);
  });

  it('a source that throws is an error, with no exception from the watch', async () => {
    const bad = signalOf(false);
    const data = resource(
      () => {
        if (bad()) throw new Error('bad source');
        return 'a';
      },
      (value) => Promise.resolve(value),
    );
    const view = inContext(() => computed(() => `${data.current ?? '-'}:${String((data.error as Error | undefined)?.message)}`));
    expect(view()).toBe('-:undefined');
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(view()).toBe('a:undefined');
    bad.set(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(view()).toBe('-:bad source');
  });

  it('follows searchParam', async () => {
    history.replaceState(null, '', '/?tab=two');
    const tab = searchParam('tab', { default: 'one', parse: (s: string) => s });
    const view = inContext(() => computed(() => tab.current));
    expect(view()).toBe('two');
    tab.current = 'three';
    await settle();
    expect(view()).toBe('three');
    expect(location.search).toBe('?tab=three');
  });

  it('follows the window values', async () => {
    const view = inContext(() => computed(() => innerWidth.current));
    expect(view()).toBe(window.innerWidth);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 321 });
    window.dispatchEvent(new Event('resize'));
    await settle();
    expect(view()).toBe(321);
  });

  it('follows createSubscriber, and stops with the injector', async () => {
    let update!: () => void;
    let stops = 0;
    let value = 1;
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const read = runInInjectionContext(injector, () =>
      createSubscriber((u) => {
        update = u;
        return () => stops++;
      }),
    );
    const view = runInInjectionContext(injector, () => computed(() => (read(), value)));
    expect(view()).toBe(1);
    value = 2;
    update();
    await settle();
    expect(view()).toBe(2);
    injector.destroy();
    expect(stops).toBe(1);
  });
});

describe('hydration', () => {
  it('shows what the server gave until the app is stable, then the real value', async () => {
    matches = true;
    document.body.innerHTML = '<app-root ng-server-context="ssr"></app-root>';
    TestBed.configureTestingModule({ providers: [provideRunes()] });
    // The initializer runs when the app is created.
    TestBed.inject(ApplicationRef);
    const wide = inContext(() => new MediaQuery('(min-width: 1px)', false));
    const view = inContext(() => computed(() => wide.current));
    expect(view()).toBe(false);
    for (let i = 0; i < 5; i++) await settle();
    await TestBed.inject(ApplicationRef).whenStable();
    for (let i = 0; i < 5; i++) await settle();
    expect(view()).toBe(true);
    document.body.innerHTML = '';
  });
});

// M67: the way for a resolver to see a failed request, on the server too.
describe('load({ throw: true })', () => {
  it('rejects with what the request threw', async () => {
    const down = new Error('down');
    const failing = resource(
      () => 'a',
      async () => {
        throw down;
      },
    );
    await expect(failing.load({ throw: true })).rejects.toBe(down);
    await expect(failing.load()).resolves.toBeUndefined();
  });
});

// M69: `ReactiveValue` is exported, for a value of the app's own with `current`.
describe('ReactiveValue', () => {
  it('is followed by Angular, and lets go of its listener when the injector goes', async () => {
    const { ReactiveValue } = await import('../src/reactivity.ts');
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    let n = 1;
    const mine = new Set<() => void>();
    const value = runInInjectionContext(
      injector,
      () =>
        new ReactiveValue(
          () => n,
          (update) => {
            mine.add(update);
            return () => mine.delete(update);
          },
          0,
        ),
    );
    const view = runInInjectionContext(injector, () => computed(() => value.current));
    expect(view()).toBe(1);
    expect(mine.size).toBe(1);
    n = 2;
    mine.forEach((update) => update());
    await new Promise((resolve) => setTimeout(resolve));
    expect(view()).toBe(2);
    injector.destroy();
    expect(mine.size).toBe(0);
  });
});
