// What a write tells the cache of a resource: update(), `for`, groups, and when invalidate() asks (M62).
import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { effect, signal } from '../src/graph';
import { Resource, ResourceGroup, resource, resourceGroup, type ResourceContext } from '../src/reactivity';

interface Product {
  id: string;
  price: number;
  stock: number;
}
const shirt: Product = { id: 'shirt', price: 10, stock: 5 };
const lamp: Product = { id: 'lamp', price: 20, stock: 7 };

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The page of one product, with requests that the test answers. */
function shop(options: { staleTime?: number; max?: number; keepPrevious?: boolean; initial?: Product } = {}) {
  const id = signal<string | undefined>('shirt');
  const asked: { id: string; signal: AbortSignal; answer: (value: Product) => void; fail: (error: unknown) => void }[] = [];
  const product = resource(
    () => id.get(),
    (id, { signal }: ResourceContext) =>
      new Promise<Product>((answer, fail) => asked.push({ id, signal, answer, fail })),
    { staleTime: 1000, name: 'product', ...options } as { staleTime: number },
  );
  const seen: (Product | undefined)[] = [];
  const read = () => effect(() => void seen.push(product.current));
  const answer = async (value: Product) => {
    asked.at(-1)!.answer(value);
    await settle();
  };
  return { id, asked, product, read, seen, answer };
}

beforeEach(() => {
  vi.stubGlobal('document', {});
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('update', () => {
  test('changes the answer that is shown and keeps its age', async () => {
    const { product, asked, read, seen, answer } = shop();
    const stop = read();
    await answer(shirt);
    vi.advanceTimersByTime(900);
    product.update((current) => ({ ...current, stock: 4 }));
    expect(product.current).toEqual({ ...shirt, stock: 4 });
    expect(seen.at(-1)).toEqual({ ...shirt, stock: 4 });
    expect([product.loading, asked.length]).toEqual([false, 1]);
    stop();
    await settle();
    // As old as the answer: a set() would have made it fresh for another second.
    vi.advanceTimersByTime(200);
    const again = read();
    expect(asked).toHaveLength(2);
    again();
  });

  test('lets a request that runs finish, which replaces it', async () => {
    const { product, asked, read, answer } = shop();
    const stop = read();
    await answer(shirt);
    const refetched = product.refetch();
    product.update((current) => ({ ...current, stock: 4 }));
    expect([product.current?.stock, product.loading, asked.at(-1)!.signal.aborted]).toEqual([4, true, false]);
    await answer({ ...shirt, stock: 3 });
    await refetched;
    expect([product.current?.stock, product.loading]).toEqual([3, false]);
    stop();
  });

  test('does nothing without an answer of that source value', async () => {
    const { id, product, asked, read, answer } = shop({ keepPrevious: true });
    const fn = vi.fn((current: Product) => ({ ...current, stock: 0 }));
    product.update(fn);
    const stop = read();
    product.update(fn);
    expect([product.current, product.loading]).toEqual([undefined, true]);
    await answer(shirt);
    // The data of the shirt is shown while the lamp is asked for: it is not the lamp's.
    id.set('lamp');
    expect(product.current).toBe(shirt);
    product.update(fn);
    id.set(undefined);
    product.update(fn);
    expect(fn).not.toHaveBeenCalled();
    id.set('shirt');
    expect(product.current).toBe(shirt);
    expect(asked.map((request) => request.id)).toEqual(['shirt', 'lamp']);
    stop();
  });

  test('keeps an error, a stale mark and what dehydrate() leaves out', async () => {
    const { product, asked, read, answer } = shop({ initial: shirt });
    product.update((current) => ({ ...current, stock: 1 }));
    expect(product.current?.stock).toBe(1);
    // `initial` is still no answer of the server.
    expect(product.dehydrate()).toBeUndefined();
    const stop = read();
    void product.refetch();
    asked.at(-1)!.fail(new Error('down'));
    await settle();
    product.update((current) => ({ ...current, stock: 2 }));
    expect([product.current?.stock, String(product.error)]).toEqual([2, 'Error: down']);
    void product.refetch();
    await answer(shirt);
    stop();
    await settle();
    void product.invalidate();
    product.update((current) => ({ ...current, stock: 3 }));
    const before = asked.length;
    const again = read();
    expect(asked).toHaveLength(before + 1);
    again();
  });

  test('with no reader, for the source value of now', async () => {
    const { id, product, read, answer } = shop();
    const stop = read();
    await answer(shirt);
    id.set('lamp');
    await answer(lamp);
    stop();
    await settle();
    id.set('shirt');
    product.update((current) => ({ ...current, stock: 1 }));
    expect(product.current).toEqual({ ...shirt, stock: 1 });
    id.set('lamp');
    expect(product.current).toBe(lamp);
  });

  test('is not followed, and tells nobody when nothing changed', async () => {
    const { product, read, seen, answer } = shop();
    const stop = read();
    await answer(shirt);
    const other = signal(1);
    let runs = 0;
    const count = seen.length;
    const stopOther = effect(() => {
      runs++;
      product.update((current) => (other.get(), current));
    });
    other.set(2);
    expect([runs, seen.length]).toEqual([1, count]);
    expect(() =>
      product.update(() => {
        throw new Error('no');
      }),
    ).toThrow('no');
    expect(product.current).toBe(shirt);
    stopOther();
    stop();
  });

  test('of a resource with a fetcher alone', async () => {
    const list = resource(async () => ['a']);
    const stop = effect(() => void list.current);
    await settle();
    list.update((items) => [...items, 'b']);
    expect(list.current).toEqual(['a', 'b']);
    stop();
  });
});

describe('for', () => {
  test('set() of another source value is kept for it and not shown', async () => {
    const { id, product, asked, read, answer } = shop();
    const stop = read();
    await answer(shirt);
    id.set('lamp');
    // The answer of a write to the shirt comes after the visitor has gone to the lamp.
    product.set({ ...shirt, stock: 0 }, { for: 'shirt' });
    expect([product.current, product.loading, asked.at(-1)!.signal.aborted]).toEqual([undefined, true, false]);
    await answer(lamp);
    expect(product.current).toBe(lamp);
    id.set('shirt');
    expect([product.current?.stock, product.loading, asked.length]).toEqual([0, false, 2]);
    stop();
  });

  test('set() of the source value of now is a set()', async () => {
    const { product, asked, read, answer } = shop();
    const stop = read();
    await answer(shirt);
    void product.refetch();
    product.set({ ...shirt, stock: 1 }, { for: 'shirt' });
    expect([product.current?.stock, product.loading, asked.at(-1)!.signal.aborted]).toEqual([1, false, true]);
    stop();
  });

  test('update() of another source value, and of one with no answer', async () => {
    const { id, product, read, answer } = shop();
    const stop = read();
    await answer(shirt);
    id.set('lamp');
    await answer(lamp);
    product.update((current) => ({ ...current, stock: 1 }), { for: 'shirt' });
    expect(product.current).toBe(lamp);
    const fn = vi.fn((current: Product) => current);
    product.update(fn, { for: 'chair' });
    expect(fn).not.toHaveBeenCalled();
    id.set('shirt');
    expect(product.current?.stock).toBe(1);
    stop();
  });

  test('writes nothing for a value that means "do not fetch"', async () => {
    const { product, read, answer } = shop();
    const stop = read();
    await answer(shirt);
    // As the id of a page that was left would be.
    const gone = undefined as unknown as string;
    product.set(lamp, { for: gone });
    product.update(() => lamp, { for: gone });
    expect(product.current).toBe(shirt);
    stop();
  });

  test('an object, whatever the order of its keys; the answer that is shown is not the one that goes', async () => {
    const page = signal(1);
    const list = resource(
      () => ({ page: page.get(), text: 'a' }),
      async ({ page }) => `page ${page}`,
      { staleTime: Infinity, max: 1 },
    );
    const stop = effect(() => void list.current);
    await settle();
    list.set('other', { for: { text: 'a', page: 2 } });
    expect(list.current).toBe('page 1');
    list.update((text) => `${text}!`);
    expect(list.current).toBe('page 1!');
    list.set('mine', { for: { text: 'a', page: 1 } });
    expect(list.current).toBe('mine');
    stop();
  });

  test('with no reader, when the source has moved', async () => {
    const { id, product, read, answer } = shop();
    const stop = read();
    await answer(shirt);
    stop();
    await settle();
    id.set('lamp');
    product.set({ ...shirt, stock: 0 }, { for: 'shirt' });
    expect(product.current).toBeUndefined();
    product.set(lamp, { for: 'lamp' });
    expect(product.current).toBe(lamp);
  });

  test('is typed by what the source gives', () => {
    const { product } = shop();
    expectTypeOf(product).toEqualTypeOf<Resource<Product, Product | undefined, string>>();
    // An annotation without the third type goes on compiling.
    const loose: Resource<Product> = product;
    const list = resource(async () => ['a'], { initial: [] });
    const exact: Resource<string[], string[]> = list;
    expectTypeOf(loose.set).parameter(0).toEqualTypeOf<Product>();
    expectTypeOf(exact.current).toEqualTypeOf<string[]>();
    const wrong = () => {
      // @ts-expect-error a number is no id
      product.set(shirt, { for: 1 });
      // @ts-expect-error a fetcher alone has one answer
      list.set([], { for: 'x' });
      // @ts-expect-error not a value that means "do not fetch"
      product.update((current) => current, { for: undefined });
    };
    void wrong;
  });
});

describe('invalidate', () => {
  test('asks in a microtask, once for several calls, and not for a reader who has left', async () => {
    const { product, asked, read, answer } = shop();
    const stop = read();
    await answer(shirt);
    const done = product.invalidate();
    void product.invalidate();
    expect([product.loading, asked.length]).toEqual([true, 1]);
    await Promise.resolve();
    expect(asked).toHaveLength(2);
    await answer({ ...shirt, stock: 1 });
    await done;
    expect([product.current?.stock, product.loading]).toEqual([1, false]);

    const left = product.invalidate();
    stop();
    await left;
    await settle();
    expect(asked).toHaveLength(2);
    // A reader that comes finds the old answer, and asks.
    const again = read();
    expect([product.current?.stock, product.loading, asked.length]).toEqual([1, true, 3]);
    again();
  });

  test('a set() just after it is what is shown, with no request', async () => {
    const { product, asked, read, answer } = shop();
    const stop = read();
    await answer(shirt);
    void product.invalidate();
    product.set({ ...shirt, stock: 1 });
    await settle();
    expect([product.current?.stock, product.loading, asked.length]).toEqual([1, false, 1]);
    stop();
  });
});

describe('resourceGroup', () => {
  const counted = (options: object) => {
    let n = 0;
    return resource(async () => ++n, { staleTime: Infinity, ...options });
  };
  const follow = (...all: Resource<number>[]) => all.map((each) => effect(() => void each.current));

  test('invalidates its members, and nothing else', async () => {
    const orders = resourceGroup('orders');
    const visitor = resourceGroup('visitor');
    const list = counted({ groups: [orders, visitor] });
    const count = counted({ groups: [orders] });
    const account = counted({ groups: [visitor] });
    const products = counted({});
    const all = [list, count, account, products];
    const stops = follow(...all);
    await settle();
    await orders.invalidate();
    expect(all.map((each) => each.current)).toEqual([2, 2, 1, 1]);
    // One that is in both is asked for once.
    void orders.invalidate();
    await visitor.invalidate();
    expect(all.map((each) => each.current)).toEqual([3, 3, 2, 1]);
    expect(orders.name).toBe('orders');
    stops.forEach((stop) => stop());
  });

  test('clears its members at once, for all readers together', async () => {
    const visitor = resourceGroup('visitor');
    const [a, b] = [counted({ groups: [visitor] }), counted({ groups: [visitor] })];
    const stops = follow(a, b);
    await settle();
    const seen: unknown[] = [];
    stops.push(effect(() => void seen.push([a.current, b.current])));
    visitor.clear();
    expect(seen).toEqual([[1, 1], [undefined, undefined]]);
    await settle();
    expect([a.current, b.current]).toEqual([2, 2]);
    stops.forEach((stop) => stop());
  });

  test('refuses a name in place of a group, and keeps no list of its own', () => {
    expect(() => counted({ groups: ['orders'] })).toThrow('resourceGroup');
    expect(resourceGroup('a')).toBeInstanceOf(ResourceGroup);
    expect(resourceGroup('a')).not.toBe(resourceGroup('a'));
  });
});

describe('a group on the server and its memory', () => {
  test('has no members on the server, where one request would reach those of another', async () => {
    vi.stubGlobal('document', undefined);
    const orders = resourceGroup('orders');
    const mine = resource(async () => 'mine', { groups: [orders] });
    await mine.load();
    orders.clear();
    await orders.invalidate();
    expect(mine.dehydrate()?.data).toBe('mine');
  });

  test('does not keep a resource that nothing else holds', async () => {
    const orders = resourceGroup('orders');
    const made = (() => new WeakRef(resource(async () => 1, { groups: [orders] })))();
    await vi.waitFor(() => {
      (globalThis as { gc?: () => void }).gc!();
      // Not `expect(made.deref())`: the error of a failed try would hold it.
      expect(made.deref() === undefined).toBe(true);
    });
    expect(() => orders.clear()).not.toThrow();
  });

  test('goes on after a member that fails', async () => {
    const visitor = resourceGroup('visitor');
    const id = signal<unknown>(1);
    const bad = resource(() => id.get(), async () => 'x', { groups: [visitor], name: 'bad' });
    const good = resource(async () => 'secret', { groups: [visitor], staleTime: Infinity });
    const stop = effect(() => void good.current);
    await settle();
    vi.spyOn(bad, 'clear').mockImplementation(() => {
      throw new Error('no');
    });
    expect(() => visitor.clear()).toThrow('no');
    expect(good.current).toBeUndefined();
    stop();
  });
});
