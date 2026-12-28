// createSubscriber, MediaQuery and the window values: outside sources that runes
// follow while something listens.
import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { computed, effect } from '../src/graph';
import { setHydrating } from '../src/hydration';
import { frozenSnapshot, proxyVersion } from '../src/proxy';
import { RELOAD } from '../src/persisted';
import { createSubscriber, MediaQuery, persisted } from '../src/reactivity';
import { ReactiveValue } from '../src/subscriber';

/** Runs `read` in an effect and records what it gave, each time. */
function watching<T>(read: () => T): { seen: T[]; stop: () => void } {
  const seen: T[] = [];
  const stop = effect(() => void seen.push(read()));
  return { seen, stop };
}

/** An outside source: a value, and listeners to tell when it changes. */
function source<T>(value: T) {
  const listeners = new Set<() => void>();
  return {
    value,
    listeners,
    set(next: T) {
      this.value = next;
      for (const listener of listeners) listener();
    },
  };
}

describe('createSubscriber', () => {
  test('starts with the first listener, stops after the last', () => {
    const outside = source(1);
    const stop = vi.fn();
    const start = vi.fn((update: () => void) => {
      outside.listeners.add(update);
      return () => {
        stop();
        outside.listeners.delete(update);
      };
    });
    const subscribe = createSubscriber(start);
    const read = () => {
      subscribe();
      return outside.value;
    };

    // Read with nothing listening: nothing starts.
    expect(read()).toBe(1);
    expect(start).not.toHaveBeenCalled();

    const a = watching(read);
    const b = watching(read);
    expect(start).toHaveBeenCalledTimes(1);

    outside.set(2);
    expect(a.seen).toEqual([1, 2]);
    expect(b.seen).toEqual([1, 2]);

    a.stop();
    expect(stop).not.toHaveBeenCalled();
    b.stop();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(outside.listeners.size).toBe(0);

    // And again.
    const c = watching(read);
    expect(start).toHaveBeenCalledTimes(2);
    outside.set(3);
    expect(c.seen).toEqual([2, 3]);
    c.stop();
  });

  test('a derived that is listened to starts it, and gets new values', () => {
    const outside = source('a');
    const subscribe = createSubscriber((update) => {
      outside.listeners.add(update);
      return () => outside.listeners.delete(update);
    });
    const upper = computed(() => {
      subscribe();
      return outside.value.toUpperCase();
    });
    const { seen, stop } = watching(() => upper.get());
    expect(outside.listeners.size).toBe(1);
    outside.set('b');
    expect(seen).toEqual(['A', 'B']);
    stop();
    expect(outside.listeners.size).toBe(0);
  });

  test('an effect that runs again does not stop and start it', () => {
    const outside = source(0);
    const start = vi.fn((update: () => void) => {
      outside.listeners.add(update);
      return () => outside.listeners.delete(update);
    });
    const subscribe = createSubscriber(start);
    const { stop } = watching(() => {
      subscribe();
      return outside.value;
    });
    outside.set(1);
    outside.set(2);
    expect(start).toHaveBeenCalledTimes(1);
    stop();
  });

  test('start runs untracked, and may return nothing', () => {
    const subscribe = createSubscriber(() => {});
    const { seen, stop } = watching(() => {
      subscribe();
      return 1;
    });
    expect(seen).toEqual([1]);
    stop();
  });
});

describe('MediaQuery', () => {
  let lists: { query: string; matches: boolean; listeners: Set<() => void> }[];

  beforeEach(() => {
    lists = [];
    vi.stubGlobal('document', {});
    vi.stubGlobal('window', {
      matchMedia(query: string) {
        const list = {
          query,
          matches: false,
          listeners: new Set<() => void>(),
          addEventListener: (_: string, fn: () => void) => list.listeners.add(fn),
          removeEventListener: (_: string, fn: () => void) => list.listeners.delete(fn),
        };
        lists.push(list);
        return list;
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const change = (matches: boolean) => {
    for (const list of lists) {
      list.matches = matches;
      for (const listener of list.listeners) listener();
    }
  };

  test('follows the query while listened to', () => {
    const wide = new MediaQuery('(min-width: 600px)');
    expect(wide.current).toBe(false);
    const { seen, stop } = watching(() => wide.current);
    expect(lists[0]!.query).toBe('(min-width: 600px)');
    change(true);
    expect(seen).toEqual([false, true]);
    expect(wide.current).toBe(true);
    stop();
    expect(lists[0]!.listeners.size).toBe(0);
  });

  test('is state: render gets a new view of it after a change', () => {
    const wide = new MediaQuery('(min-width: 600px)');
    const version = proxyVersion(wide)!;
    const { stop } = watching(() => version.get());
    const before = frozenSnapshot(wide);
    change(true);
    const after = frozenSnapshot(wide);
    expect(after).not.toBe(before);
    expect(after.current).toBe(true);
    stop();
    expect(lists[0]!.listeners.size).toBe(0);
  });

  test('gives the fallback on the server', () => {
    vi.unstubAllGlobals();
    expect(new MediaQuery('(min-width: 600px)', true).current).toBe(true);
    expect(new MediaQuery('(min-width: 600px)').current).toBe(false);
  });
});

describe('ReactiveValue hydration', () => {
  beforeEach(() => {
    vi.stubGlobal('document', {});
  });
  afterEach(() => {
    setHydrating(false);
    vi.unstubAllGlobals();
  });

  test('multi-subscriber hydration notifies new subscriber without re-running start', () => {
    const start = vi.fn(() => () => {});
    const val = new ReactiveValue(() => 'real', start, 'fallback');

    // First subscriber attaches normally (0 -> 1).
    const first = watching(() => val.current);
    expect(first.seen).toEqual(['real']);
    expect(start).toHaveBeenCalledTimes(1);

    // Another root hydrates while the first subscriber is still active.
    setHydrating(true);
    expect(val.current).toBe('fallback');
    setHydrating(false);

    // Second subscriber attaches (1 -> 2): should bump and notify without re-running start.
    const version = proxyVersion(val)!;
    const before = version.peek();
    const second = watching(() => val.current);
    expect(start).toHaveBeenCalledTimes(1);
    expect(version.peek()).toBeGreaterThan(before);
    expect(second.seen.at(-1)).toBe('real');

    first.stop();
    second.stop();
  });

  test('attaching while hydrating keeps fallback flag until a non-hydrating attach', () => {
    const start = vi.fn(() => () => {});
    const val = new ReactiveValue(() => 'real', start, 'fallback');

    setHydrating(true);
    // 0 -> 1 while hydrating
    const first = watching(() => val.current);
    expect(first.seen).toEqual(['fallback']);
    expect(start).toHaveBeenCalledTimes(1);
    setHydrating(false);

    // 1 -> 2 after hydration ends should clear stood and notify existing subscriber too.
    const second = watching(() => val.current);
    expect(start).toHaveBeenCalledTimes(1);
    expect(first.seen.at(-1)).toBe('real');
    expect(second.seen.at(-1)).toBe('real');

    first.stop();
    second.stop();
  });
});

describe('window values', () => {
  let listeners: Map<string, Set<() => void>>;
  let fake: Record<string, unknown>;

  beforeEach(() => {
    listeners = new Map();
    fake = {
      innerWidth: 800,
      scrollY: 0,
      navigator: { onLine: true },
      addEventListener: (name: string, fn: () => void) => {
        if (!listeners.has(name)) listeners.set(name, new Set());
        listeners.get(name)!.add(fn);
      },
      removeEventListener: (name: string, fn: () => void) => listeners.get(name)?.delete(fn),
    };
    vi.stubGlobal('document', {});
    vi.stubGlobal('window', fake);
  });
  afterEach(() => vi.unstubAllGlobals());

  const fire = (name: string) => {
    for (const fn of listeners.get(name) ?? []) fn();
  };

  test('innerWidth follows resize, and stops listening after', async () => {
    const { innerWidth } = await import('../src/window');
    const { seen, stop } = watching(() => innerWidth.current);
    fake.innerWidth = 500;
    fire('resize');
    expect(seen).toEqual([800, 500]);
    stop();
    expect(listeners.get('resize')!.size).toBe(0);
  });

  test('scrollY follows scroll; online follows online and offline', async () => {
    const { online, scrollY } = await import('../src/window');
    const scrolled = watching(() => scrollY.current);
    fake.scrollY = 40;
    fire('scroll');
    expect(scrolled.seen).toEqual([0, 40]);
    scrolled.stop();

    const connected = watching(() => online.current);
    (fake.navigator as { onLine: boolean }).onLine = false;
    fire('offline');
    expect(connected.seen).toEqual([true, false]);
    connected.stop();
  });

  test('devicePixelRatio is read without matchMedia, as in jsdom', async () => {
    fake.devicePixelRatio = 2;
    const { devicePixelRatio } = await import('../src/window');
    const { seen, stop } = watching(() => devicePixelRatio.current);
    expect(seen).toEqual([2]);
    stop();
  });

  test('are undefined on the server', async () => {
    vi.unstubAllGlobals();
    const { innerWidth, online } = await import('../src/window');
    expect(innerWidth.current).toBeUndefined();
    expect(online.current).toBeUndefined();
  });
});

test('types', async () => {
  const window = await import('../src/window');
  expectTypeOf(createSubscriber).parameter(0).toEqualTypeOf<(update: () => void) => (() => void) | void>();
  expectTypeOf(createSubscriber(() => {})).toEqualTypeOf<() => void>();
  expectTypeOf(new MediaQuery('(min-width: 1px)').current).toEqualTypeOf<boolean>();
  expectTypeOf(window.innerWidth.current).toEqualTypeOf<number | undefined>();
  expectTypeOf(window.online.current).toEqualTypeOf<boolean | undefined>();
  // Only type-checked.
  () => {
    // @ts-expect-error read-only
    window.innerWidth.current = 1;
  };
});


describe('window values read every frame', () => {
  let frames: Map<number, () => void>;
  let next: number;
  let fake: Record<string, unknown>;
  const step = () => {
    const due = [...frames.values()];
    frames.clear();
    for (const fn of due) fn();
  };

  beforeEach(() => {
    frames = new Map();
    next = 1;
    fake = { screenLeft: 10, screenTop: 20 };
    vi.stubGlobal('document', {});
    vi.stubGlobal('window', fake);
    vi.stubGlobal('requestAnimationFrame', (fn: () => void) => {
      frames.set(next, fn);
      return next++;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => void frames.delete(id));
  });
  afterEach(() => vi.unstubAllGlobals());

  test('screenLeft updates only when the value changes', async () => {
    const { screenLeft } = await import('../src/window');
    const { seen, stop } = watching(() => screenLeft.current);
    step();
    step();
    expect(seen).toEqual([10]);
    fake.screenLeft = 30;
    step();
    expect(seen).toEqual([10, 30]);
    step();
    expect(seen).toEqual([10, 30]);
    stop();
  });

  test('stopping cancels the pending frame', async () => {
    const { screenTop } = await import('../src/window');
    const { stop } = watching(() => screenTop.current);
    expect(frames.size).toBe(1);
    stop();
    expect(frames.size).toBe(0);
  });
});

describe('watching on the server', () => {
  beforeEach(() => vi.unstubAllGlobals());

  test('MediaQuery can be watched on the server without throwing', () => {
    const mq = new MediaQuery('(min-width: 600px)', true);
    const { seen, stop } = watching(() => mq.current);
    try {
      expect(seen).toEqual([true]);
    } finally {
      stop();
    }
  });

  test('window values can be watched on the server without throwing', async () => {
    const { innerWidth, screenLeft } = await import('../src/window');
    const w = watching(() => innerWidth.current);
    const s = watching(() => screenLeft.current);
    try {
      expect(w.seen).toEqual([undefined]);
      expect(s.seen).toEqual([undefined]);
    } finally {
      w.stop();
      s.stop();
    }
  });

  test('persisted can be watched and reloaded on the server without throwing', () => {
    const p = persisted('k', 'init');
    const pw = watching(() => p.current);
    try {
      expect(pw.seen).toEqual(['init']);
      const version = proxyVersion(p)!;
      const before = version.peek();
      expect(() => p[RELOAD]()).not.toThrow();
      expect(version.peek()).toBe(before);
    } finally {
      pw.stop();
    }
  });
});
