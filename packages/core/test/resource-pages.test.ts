// `pages`: a list that grows page by page, as one answer of a resource.
import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { effect, signal } from '../src/graph';
import { setHydrating } from '../src/hydration';
import {
  bindPages,
  pages,
  type PageContext,
  type Pages,
  type PagesOptions,
  type ResourceClient,
  type ResourceDehydrated,
} from '../src/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

interface Page {
  /** What was asked for and when: `a1@1` is page 1 of `a`, from the first edition. */
  id: string;
  next?: number;
}
interface Held {
  what: string;
  signal: AbortSignal;
  answer(): void;
  fail(error: unknown): void;
}

/** Lists of pages by name, a log of what was asked for, and answers that wait when they are told to. */
function library(sizes: Record<string, number> = {}) {
  const log: string[] = [];
  const held: Held[] = [];
  const state = { edition: 1, hold: false };
  const page = (name: string, n: number): Page => ({
    id: `${name}${n}@${state.edition}`,
    next: n < (sizes[name] ?? 3) ? n + 1 : undefined,
  });
  const fetcher = (name: string, { cursor = 1, signal }: PageContext<number>) =>
    new Promise<Page>((resolve, reject) => {
      const what = `${name}${cursor}`;
      log.push(what);
      const answer = () => resolve(page(name, cursor));
      if (state.hold) held.push({ what, signal, answer, fail: reject });
      else answer();
    });
  return { log, held, state, sizes, fetcher, last: () => held[held.length - 1]! };
}

const next = (last: Page) => last.next;
const ids = (list: { readonly current: Page[] | undefined }) => list.current?.map(({ id }) => id);

const stops: (() => void)[] = [];
/** Reads all of `list` in an effect, and records what each run saw. */
function reading(list: Pages<Page, Page[] | undefined, any>) {
  const seen: string[] = [];
  const stop = effect(() => {
    const { current, loading, loadingMore, hasMore, error } = list;
    const flags = [loading && 'loading', loadingMore && 'loadingMore', hasMore && 'hasMore', error !== undefined && 'error'];
    seen.push([current?.map(({ id }) => id).join(' ') ?? '-', ...flags.filter(Boolean)].join(' | '));
  });
  stops.push(stop);
  return { seen, stop, last: () => seen[seen.length - 1] };
}

beforeEach(() => vi.stubGlobal('document', {}));
afterEach(async () => {
  for (const stop of stops.splice(0)) stop();
  await settle();
  setHydrating(false);
  vi.unstubAllGlobals();
});

describe('more()', () => {
  test('P1: asks for the new page alone, and the list stays', async () => {
    const { log, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next });
    const { seen } = reading(list);
    await settle();
    await list.more();
    await list.more();
    expect(log).toEqual(['a1', 'a2', 'a3']);
    expect(seen).toEqual([
      '- | loading',
      'a1@1 | hasMore',
      'a1@1 | loading | loadingMore | hasMore',
      'a1@1 a2@1 | hasMore',
      'a1@1 a2@1 | loading | loadingMore | hasMore',
      'a1@1 a2@1 a3@1',
    ]);
  });

  test('P1: with a fetcher alone', async () => {
    const { log, fetcher } = library();
    const list = pages((context: PageContext<number>) => fetcher('x', context), { next });
    reading(list);
    await settle();
    await list.more();
    expect(ids(list)).toEqual(['x1@1', 'x2@1']);
    expect(log).toEqual(['x1', 'x2']);
  });

  test('P2: each source value keeps its list', async () => {
    const { log, fetcher } = library();
    const name = signal('a');
    const list = pages(() => name.get(), fetcher, { next, staleTime: 60_000 });
    const { last } = reading(list);
    await settle();
    await list.more();
    name.set('b');
    expect(last()).toBe('- | loading');
    await settle();
    expect(ids(list)).toEqual(['b1@1']);
    name.set('a');
    expect(last()).toBe('a1@1 a2@1 | hasMore');
    await settle();
    expect(log).toEqual(['a1', 'a2', 'b1']);
  });

  test('P6: twice is one request, and both promises end with it', async () => {
    const { log, state, last, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next });
    reading(list);
    await settle();
    state.hold = true;
    const ended: number[] = [];
    void list.more().then(() => ended.push(1));
    void list.more().then(() => ended.push(2));
    await settle();
    expect(ended).toEqual([]);
    last().answer();
    await settle();
    expect(ended).toEqual([1, 2]);
    expect(log).toEqual(['a1', 'a2']);
    expect(ids(list)).toEqual(['a1@1', 'a2@1']);
  });

  test('P6: asks for nothing at the end, while `when` gives false, with an idle source, and with no answer yet', async () => {
    const { log, state, fetcher } = library({ a: 1 });
    const on = signal(true);
    const name = signal<string | undefined>('a');
    const list = pages(() => name.get(), fetcher, { next, when: () => on.get() });
    reading(list);
    await list.more();
    await settle();
    expect(list.hasMore).toBe(false);
    await list.more();
    name.set('b');
    await settle();
    expect(list.hasMore).toBe(true);
    on.set(false);
    await list.more();
    on.set(true);
    await settle();
    name.set(undefined);
    expect(list.hasMore).toBe(false);
    await list.more();
    state.hold = true;
    name.set('c');
    await list.more();
    expect(log).toEqual(['a1', 'b1', 'b1', 'c1']);
  });

  test('P6: asks for nothing on a server', async () => {
    const { log, fetcher } = library();
    vi.stubGlobal('document', undefined);
    const list = pages(() => 'a', fetcher, { next });
    await list.load();
    await list.more();
    expect(log).toEqual(['a1']);
    expect(list.hasMore).toBe(true);
  });

  test('P7: a new source value while it runs: aborted, the page joins no list, and readers are told', async () => {
    const { log, state, held, fetcher } = library();
    const name = signal('a');
    const list = pages(() => name.get(), fetcher, { next, keepPrevious: true });
    const told: boolean[] = [];
    stops.push(effect(() => void told.push(list.loadingMore)));
    await settle();
    state.hold = true;
    void list.more();
    expect(told.at(-1)).toBe(true);
    const runs = told.length;
    name.set('b');
    // `current` and `loading` are what they were: only this has changed.
    expect(ids(list)).toEqual(['a1@1']);
    expect(list.loading).toBe(true);
    expect(told.slice(runs)).toEqual([false]);
    expect(list.hasMore).toBe(false);
    expect(held[0]!.signal.aborted).toBe(true);
    held[0]!.answer();
    held[1]!.answer();
    await settle();
    expect(ids(list)).toEqual(['b1@1']);
    state.hold = false;
    name.set('a');
    expect(ids(list)).toEqual(['a1@1']);
    expect(log).toEqual(['a1', 'a2', 'b1', 'a1']);
  });

  test('P11: the last reader leaves while it runs: aborted, and nothing after it', async () => {
    const { log, state, held, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next, staleTime: 60_000 });
    const { stop } = reading(list);
    await settle();
    state.hold = true;
    void list.more();
    stop();
    await settle();
    expect(held[0]!.signal.aborted).toBe(true);
    expect(list.loadingMore).toBe(false);
    held[0]!.answer();
    await settle();
    const { seen } = reading(list);
    await settle();
    // One run: the start of a reader changes nothing while it reads.
    expect(seen).toEqual(['a1@1 | hasMore']);
    expect(log).toEqual(['a1', 'a2']);
  });

  test('with no reader it asks for the next page of the source of now', async () => {
    const { log, fetcher } = library();
    let name = 'a';
    const list = pages(() => name, fetcher, { next });
    await list.load();
    await list.more();
    name = 'b';
    expect(list.hasMore).toBe(false);
    await list.more();
    name = 'a';
    expect(list.hasMore).toBe(true);
    await list.more();
    expect(ids(list)).toEqual(['a1@1', 'a2@1', 'a3@1']);
    expect(log).toEqual(['a1', 'a2', 'a3']);
  });

  test('a page is asked for with the source value of its first page', async () => {
    const asked: unknown[] = [];
    const filter = { name: 'a' };
    const list = pages(
      () => filter,
      async (source, { cursor }: PageContext<number>) => {
        asked.push([source.name, cursor]);
        // The state changes between two pages, and nothing follows the source.
        filter.name = 'b';
        return { id: source.name, next: (cursor ?? 1) + 1 } as Page;
      },
      { next: (last, source) => (asked.push(source.name), last.next! > 2 ? undefined : last.next), all: true },
    );
    await list.load();
    expect(asked.filter(Array.isArray)).toEqual([['a', undefined], ['a', 2]]);
    expect(asked.filter((one) => typeof one === 'string').every((one) => one === 'a')).toBe(true);
  });
});

describe('writes', () => {
  test('P3: update() reaches every page, and one made while more() runs stays', async () => {
    const { state, last, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next });
    reading(list);
    await settle();
    await list.more();
    const mark = (all: Page[]) => all.map((page) => ({ ...page, id: `${page.id}!` }));
    list.update(mark);
    expect(ids(list)).toEqual(['a1@1!', 'a2@1!']);
    state.hold = true;
    const more = list.more();
    list.update(mark);
    last().answer();
    await more;
    expect(ids(list)).toEqual(['a1@1!!', 'a2@1!!', 'a3@1']);
  });

  test('P3: set() drops the more() that runs', async () => {
    const { state, held, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next });
    const { last } = reading(list);
    await settle();
    state.hold = true;
    const more = list.more();
    list.set([{ id: 'mine', next: 9 }]);
    expect(last()).toBe('mine | hasMore');
    expect(held[0]!.signal.aborted).toBe(true);
    held[0]!.answer();
    await more;
    expect(ids(list)).toEqual(['mine']);
  });
});

describe('a request for the whole list', () => {
  test('P4: invalidate() asks for the pages that are shown, in order, each with the cursor of the new one', async () => {
    const asked: string[] = [];
    let edition = 1;
    const list = pages(
      () => 'a',
      async (_: string, { cursor }: PageContext<string>) => {
        asked.push(cursor ?? 'first');
        const n = Number(cursor?.split('-')[1] ?? 1);
        return { n, edition, cursor: n < 3 ? `e${edition}-${n + 1}` : undefined };
      },
      { next: (last) => last.cursor },
    );
    const seen: string[] = [];
    stops.push(effect(() => void seen.push((list.current ?? []).map((page) => `${page.n}@${page.edition}`).join(' '))));
    await settle();
    await list.more();
    asked.length = seen.length = 0;
    edition = 2;
    await list.invalidate();
    expect(asked).toEqual(['first', 'e2-2']);
    // `loading` is read by the same version; what is shown changes once, at the end.
    expect(seen).toEqual(['1@1 2@1', '1@2 2@2']);
  });

  test('P4: it stops early when the list has become shorter', async () => {
    const { log, state, sizes, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next });
    reading(list);
    await settle();
    await list.more();
    await list.more();
    log.length = 0;
    sizes.a = 2;
    state.edition = 2;
    await list.refetch();
    expect(log).toEqual(['a1', 'a2']);
    expect(ids(list)).toEqual(['a1@2', 'a2@2']);
    expect(list.hasMore).toBe(false);
  });

  test('P4: a refetch is stopped after the page that runs when it is aborted', async () => {
    const { log, state, held, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next });
    const { stop } = reading(list);
    await settle();
    await list.more();
    log.length = 0;
    state.hold = true;
    void list.refetch();
    stop();
    await settle();
    held[0]!.answer();
    await settle();
    expect(log).toEqual(['a1']);
  });

  test('P5: page 2 of a refetch fails: the old list stays, still old', async () => {
    const { log, state, last, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next, staleTime: 60_000 });
    const reader = reading(list);
    await settle();
    await list.more();
    state.edition = 2;
    state.hold = true;
    void list.invalidate();
    await settle();
    last().answer();
    await settle();
    last().fail(new Error('no'));
    await settle();
    expect(reader.last()).toBe('a1@1 a2@1 | hasMore | error');
    reader.stop();
    await settle();
    log.length = 0;
    state.hold = false;
    // Old: the next reader asks, although `staleTime` has not passed.
    reading(list);
    await settle();
    expect(log).toEqual(['a1', 'a2']);
    expect(ids(list)).toEqual(['a1@2', 'a2@2']);
    expect(list.error).toBeUndefined();
  });

  test('P5: more() fails: the pages stay, and the next one asks for the same page', async () => {
    const { log, state, last, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next });
    const reader = reading(list);
    await settle();
    state.hold = true;
    const more = list.more();
    last().fail(new Error('no'));
    await more;
    expect(reader.last()).toBe('a1@1 | hasMore | error');
    state.hold = false;
    await list.more();
    expect(reader.last()).toBe('a1@1 a2@1 | hasMore');
    expect(log).toEqual(['a1', 'a2', 'a2']);
  });

  test('P8: more() just after invalidate() is one request for one page more', async () => {
    const { log, state, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next });
    const { seen } = reading(list);
    await settle();
    log.length = seen.length = 0;
    state.edition = 2;
    void list.invalidate();
    await list.more();
    await settle();
    expect(log).toEqual(['a1', 'a2']);
    expect(seen).toEqual(['a1@1 | loading | hasMore', 'a1@1 | loading | loadingMore | hasMore', 'a1@2 a2@2 | hasMore']);
  });

  test('P8: more() on a list that is old and that nobody read asks for all of it', async () => {
    const { log, state, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next, staleTime: Infinity });
    await list.load();
    await list.invalidate();
    log.length = 0;
    state.edition = 2;
    await list.more();
    expect(log).toEqual(['a1', 'a2']);
    expect(ids(list)).toEqual(['a1@2', 'a2@2']);
  });

  test('invalidate() while more() runs asks for the pages that are shown and the one that was asked for', async () => {
    const { log, state, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next });
    const { last } = reading(list);
    await settle();
    log.length = 0;
    state.hold = true;
    void list.more();
    state.hold = false;
    state.edition = 2;
    await list.invalidate();
    expect(log).toEqual(['a2', 'a1', 'a2']);
    expect(last()).toBe('a1@2 a2@2 | hasMore');
  });

  test('P9: `all` reads to the end, at the start and after invalidate(), and more() does nothing', async () => {
    const { log, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next, all: true });
    const { seen } = reading(list);
    await settle();
    expect(seen).toEqual(['- | loading', 'a1@1 a2@1 a3@1']);
    await list.more();
    await list.invalidate();
    expect(log).toEqual(['a1', 'a2', 'a3', 'a1', 'a2', 'a3']);
  });

  test('P9: a `next` that repeats its cursor ends the request with an error', async () => {
    let asked = 0;
    const list = pages(
      () => 'a',
      async (_: string, context: PageContext<{ at: number }>) => {
        if (++asked > 5) throw new Error('a loop');
        return context.cursor?.at ?? 0;
      },
      { next: () => ({ at: 1 }), all: true },
    );
    reading(list as never);
    await settle();
    expect(String(list.error)).toMatch(/`next` of .* gave the cursor that it was given/);
    expect(asked).toBe(2);
  });
});

describe('a server and hydration', () => {
  test('P10: what load() gave is shown while hydrating, with the same `hasMore`, and more() goes on', async () => {
    const { log, fetcher } = library();
    const make = (hydrate?: ResourceDehydrated<Page[]>) => pages(() => 'a', fetcher, { next, hydrate });
    vi.stubGlobal('document', undefined);
    const server = make();
    expect(server.hasMore).toBe(false);
    await server.load();
    const html = [ids(server), server.hasMore, server.loading, server.loadingMore];
    expect(html).toEqual([['a1@1'], true, false, false]);
    const data = JSON.parse(JSON.stringify(server.dehydrate()));

    vi.stubGlobal('document', {});
    log.length = 0;
    setHydrating(true);
    const list = make(data);
    expect([ids(list), list.hasMore, list.loading, list.loadingMore]).toEqual(html);
    setHydrating(false);
    reading(list);
    await settle();
    expect(log).toEqual([]);
    await list.more();
    expect(log).toEqual(['a2']);
    expect(ids(list)).toEqual(['a1@1', 'a2@1']);
  });

  test('P10: `initial` counts as the first pages', async () => {
    const { log, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next, initial: [{ id: 'given', next: 2 }], staleTime: 60_000 });
    expectTypeOf(list.current).toEqualTypeOf<Page[]>();
    vi.stubGlobal('document', undefined);
    expect(list.hasMore).toBe(true);
    vi.stubGlobal('document', {});
    reading(list);
    await list.more();
    expect(ids(list)).toEqual(['given', 'a2@1']);
    expect(log).toEqual(['a2']);
  });
});

describe('bindPages', () => {
  interface Call {
    url: string;
    body?: { cursor?: number };
  }
  function client() {
    const sent: unknown[] = [];
    const followers = new Set<() => void>();
    const made: ResourceClient<Call> = {
      async send(call, context) {
        sent.push(call.body?.cursor ?? 'first');
        expect(Object.keys(context)).toEqual(['signal']);
        const n = call.body?.cursor ?? 1;
        return { id: `${call.url}${n}`, next: n < 3 ? n + 1 : undefined };
      },
      follow(old) {
        followers.add(old);
        return () => followers.delete(old);
      },
    };
    return { made, sent, followers };
  }

  test('P12: the cursor is the next call, and the client can say that the list is old', async () => {
    const { made, sent, followers } = client();
    const firsts: Call[] = [];
    const paging = {
      next: (last: Page, first: Call) => {
        firsts.push(first);
        return last.next ? { ...first, body: { ...first.body, cursor: last.next } } : undefined;
      },
    };
    const list = bindPages(made)<Page>(() => ({ url: '/a' }), paging);
    expectTypeOf(list).toEqualTypeOf<Pages<Page, Page[] | undefined, Call>>();
    const { last } = reading(list);
    await settle();
    await list.more();
    await list.more();
    expect(sent).toEqual(['first', 2, 3]);
    expect(last()).toBe('/a1 /a2 /a3');
    expect(firsts.every((first) => first.url === '/a' && !first.body)).toBe(true);
    sent.length = 0;
    expect(followers.size).toBe(1);
    for (const old of followers) old();
    await settle();
    expect(sent).toEqual(['first', 2, 3]);
  });

  test('P12: a call that is not plain data throws', () => {
    const { made } = client();
    expect(() => bindPages(made)<Page>(() => ({ url: '/a', body: new Map() }) as never, { next: () => undefined })).toThrow(
      'cannot be turned into JSON',
    );
  });

  test('the type of a page can be carried by the call', () => {
    const typed = (url: string): Call & { '~data'?: Page } => ({ url });
    const list = bindPages(client().made)(() => typed('/a'), { next: (last) => (expectTypeOf(last).toEqualTypeOf<Page>(), undefined) });
    expectTypeOf(list.current).toEqualTypeOf<Page[] | undefined>();
  });
});

test('types', () => {
  const list = pages(
    () => 'a' as string | undefined,
    async (name, { cursor }: PageContext<number>) => {
      expectTypeOf(name).toEqualTypeOf<string>();
      return { name, cursor };
    },
    { next: (last, source) => (last.cursor ?? 1) + source.length },
  );
  expectTypeOf(list).toEqualTypeOf<Pages<{ name: string; cursor: number | undefined }, { name: string; cursor: number | undefined }[] | undefined, string>>();
  expectTypeOf<PagesOptions<Page, number, string>['next']>().returns.toEqualTypeOf<number | undefined>();
});

describe('a request for the list while `more()` runs', () => {
  /** Answers what waits, until nothing does. */
  const drain = async ({ held }: { held: Held[] }) => {
    for (let at = 0; at < held.length; at++) {
      held[at]!.answer();
      await settle();
    }
  };

  test.each(['invalidate', 'refetch', 'load'] as const)('%s() ends with the page that was asked for, and `more()` waits for it', async (name) => {
    const { log, held, state, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next, staleTime: 60_000 });
    const { last } = reading(list);
    await settle();
    log.length = 0;
    state.hold = true;
    let shown: string[] | undefined;
    const more = list.more().then(() => (shown = ids(list)));
    expect(log).toEqual(['a2']);
    state.edition = 2;
    const whole = list[name]();
    await settle();
    expect(held[0]!.signal.aborted).toBe(true);
    expect([list.loadingMore, shown]).toEqual([true, undefined]);
    // Another call joins it, and one more invalidation asks for no page less.
    const again = list.more();
    void list.invalidate();
    await settle();
    await drain({ held });
    await Promise.all([more, again, whole]);
    expect(shown).toEqual(['a1@2', 'a2@2']);
    expect(last()).toBe('a1@2 a2@2 | hasMore');
    expect(log.slice(-2)).toEqual(['a1', 'a2']);
  });

  test('a `set()` and a new source value drop the page, and `more()` ends', async () => {
    const { held, state, fetcher } = library();
    const name = signal('a');
    const list = pages(() => name.get(), fetcher, { next, staleTime: 60_000 });
    reading(list);
    await settle();
    state.hold = true;
    const more = list.more();
    list.set([{ id: 'mine', next: 2 }]);
    held[0]!.answer();
    await more;
    expect(ids(list)).toEqual(['mine']);
    const other = list.more();
    name.set('b');
    held[1]!.answer();
    await other;
    expect([ids(list), list.loadingMore]).toEqual([undefined, false]);
    await drain({ held });
    expect(ids(list)).toEqual(['b1@1']);
  });

  test('an invalidation with no reader is not lost: the page is added, and the list is old', async () => {
    const { log, last, state, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next, staleTime: 60_000 });
    await list.load();
    state.hold = true;
    const more = list.more();
    void list.invalidate();
    last().answer();
    await more;
    expect(ids(list)).toEqual(['a1@1', 'a2@1']);
    expect(list.loading).toBe(true);
    state.hold = false;
    state.edition = 2;
    log.length = 0;
    reading(list);
    await settle();
    expect(log).toEqual(['a1', 'a2']);
    expect(ids(list)).toEqual(['a1@2', 'a2@2']);
  });

  test('a reader that comes after that invalidation, while the page is on its way, gets a new list', async () => {
    const { log, held, state, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next, staleTime: 60_000 });
    await list.load();
    state.hold = true;
    const more = list.more();
    void list.invalidate();
    state.hold = false;
    state.edition = 2;
    log.length = 0;
    reading(list);
    held[0]!.answer();
    await more;
    await settle();
    expect(log).toEqual(['a1', 'a2']);
    expect(ids(list)).toEqual(['a1@2', 'a2@2']);
  });

  test('`more()` after that invalidation asks for the whole list', async () => {
    const { log, held, state, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next, staleTime: 60_000 });
    await list.load();
    state.hold = true;
    const first = list.more();
    void list.invalidate();
    state.edition = 2;
    log.length = 0;
    const second = list.more();
    await drain({ held });
    await Promise.all([first, second]);
    expect(log).toEqual(['a1', 'a2']);
    expect(ids(list)).toEqual(['a1@2', 'a2@2']);
    expect(list.loading).toBe(false);
  });

  test('a reader that leaves and comes back in one task, with an invalidation between, gets a new list', async () => {
    const { log, held, state, fetcher } = library();
    const list = pages(() => 'a', fetcher, { next, staleTime: 60_000 });
    const { stop } = reading(list);
    await settle();
    state.hold = true;
    const more = list.more();
    state.hold = false;
    state.edition = 2;
    log.length = 0;
    stop();
    void list.invalidate();
    reading(list);
    held[0]!.answer();
    await more;
    await settle();
    expect(log).toEqual(['a1', 'a2']);
    expect(ids(list)).toEqual(['a1@2', 'a2@2']);
  });
});

test('`next` is given the pages so far, for an API that takes an offset and gives bare arrays', async () => {
  const all = ['a', 'b', 'c', 'd', 'e'];
  const asked: number[] = [];
  const list = pages(
    () => 'letters',
    async (_, { cursor = 0 }: PageContext<number>) => {
      asked.push(cursor);
      return all.slice(cursor, cursor + 2);
    },
    { next: (last, _, pages) => (last.length === 2 ? pages.flat().length : undefined), staleTime: 60_000 },
  );
  await list.load();
  await list.more();
  await list.more();
  expect([list.current, list.hasMore, asked]).toEqual([[['a', 'b'], ['c', 'd'], ['e']], false, [0, 2, 4]]);
  await list.refetch();
  expect(asked).toEqual([0, 2, 4, 0, 2, 4]);
  expectTypeOf<Parameters<PagesOptions<string[], number, string>['next']>>().toEqualTypeOf<
    [last: string[], source: string, pages: readonly string[][]]
  >();
});

// D-31: after a failed `more()` and a failed refetch nothing that can be read differed.
describe('moreError', () => {
  async function failing(ask: (list: Pages<Page, Page[] | undefined, any>) => unknown, before?: 'old') {
    const { held, state, fetcher, last } = library();
    const list = pages(() => 'a', fetcher, { next });
    const seen: unknown[] = [];
    stops.push(effect(() => void seen.push(list.moreError)));
    await settle();
    state.hold = true;
    if (before) void list.refetch();
    void ask(list);
    last().fail(new Error('no'));
    await settle();
    return { list, held, seen, last };
  }

  test('is what `more()` threw, until one succeeds', async () => {
    const { list, seen, last } = await failing((one) => one.more());
    expect([list.moreError, list.error, ids(list)]).toEqual([new Error('no'), new Error('no'), ['a1@1']]);
    void list.more();
    expect(list.moreError).toEqual(new Error('no'));
    last().answer();
    await settle();
    expect([list.moreError, list.error]).toEqual([undefined, undefined]);
    // One version for all that is read, so it also runs when `loading` changes.
    expect(seen.filter((one, n) => !n || one !== seen[n - 1])).toEqual([undefined, new Error('no'), undefined]);
  });

  test('is not what a refetch threw', async () => {
    const { list } = await failing((one) => one.refetch());
    expect([list.moreError, list.error]).toEqual([undefined, new Error('no')]);
  });

  test('also of a `more()` that had to ask for the whole list', async () => {
    const { list } = await failing((one) => one.more(), 'old');
    expect(list.moreError).toEqual(new Error('no'));
  });

  test('a refetch that fails after it takes its place', async () => {
    const { list, last } = await failing((one) => one.more());
    void list.refetch();
    last().fail(new Error('later'));
    await settle();
    expect([list.moreError, list.error]).toEqual([undefined, new Error('later')]);
  });

  test('ends with the source value', async () => {
    const { fetcher, state, last } = library();
    const name = signal('a');
    const list = pages(() => name.get(), fetcher, { next });
    stops.push(effect(() => void list.current));
    await settle();
    state.hold = true;
    void list.more();
    last().fail(new Error('no'));
    await settle();
    name.set('b');
    expect(list.moreError).toBeUndefined();
  });
});
