// `when`: a resource that asks only while a condition holds.
import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { effect, signal } from '../src/graph';
import { resource, type Resource, type ResourceOptions } from '../src/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The cart, which is asked for on its page only. */
function shop(options: ResourceOptions<string> = {}, open = false) {
  const page = signal(open ? 'cart' : 'home');
  const asked: { signal: AbortSignal; answer: (value: string) => void; fail: (error: unknown) => void }[] = [];
  const cart = resource(({ signal }) => new Promise<string>((answer, fail) => asked.push({ signal, answer, fail })), {
    when: () => page.get() === 'cart',
    ...options,
  });
  const read = () => effect(() => void [cart.current, cart.loading, cart.error]);
  const answer = async (value: string) => {
    asked.at(-1)!.answer(value);
    await settle();
  };
  return { page, cart, asked, read, answer };
}

beforeEach(() => vi.stubGlobal('document', {}));
afterEach(() => vi.unstubAllGlobals());

describe('with a reader', () => {
  test('nothing is asked for until it holds, and again each time that it does', async () => {
    const { page, cart, asked, read, answer } = shop();
    const stop = read();
    expect([cart.current, cart.loading, asked.length]).toEqual([undefined, false, 0]);
    page.set('cart');
    expect([cart.loading, asked.length]).toEqual([true, 1]);
    await answer('one');
    page.set('home');
    expect([cart.current, cart.loading]).toEqual(['one', false]);
    page.set('cart');
    // What it had is shown, and asked for behind it.
    expect([cart.current, cart.loading, asked.length]).toEqual(['one', true, 2]);
    await answer('two');
    expect(cart.current).toBe('two');
    stop();
  });

  test('a change that leaves it true asks for nothing, and neither does a fresh answer', async () => {
    const pages = signal(['cart']);
    let asked = 0;
    const cart = resource(async () => ++asked, { when: () => pages.get().includes('cart'), staleTime: Infinity });
    const stop = effect(() => void cart.current);
    await settle();
    pages.set(['cart', 'home']);
    pages.set([]);
    pages.set(['cart']);
    await settle();
    expect([cart.current, asked]).toEqual([1, 1]);
    stop();
  });

  test('the request that runs is aborted when it no longer holds, and its answer is dropped', async () => {
    const { page, cart, asked, read, answer } = shop({}, true);
    const stop = read();
    expect(asked).toHaveLength(1);
    page.set('home');
    expect([asked[0]!.signal.aborted, cart.loading]).toEqual([true, false]);
    await answer('late');
    expect(cart.current).toBeUndefined();
    page.set('cart');
    expect(asked).toHaveLength(2);
    stop();
  });

  test('set() without `for`, update(), invalidate() and clear() while it does not hold', async () => {
    const { page, cart, asked, read, answer } = shop({ staleTime: Infinity });
    const stop = read();
    cart.set('written');
    expect([cart.current, cart.loading]).toEqual(['written', false]);
    cart.update((text) => `${text}!`);
    page.set('cart');
    expect([cart.current, asked.length]).toEqual(['written!', 0]);
    page.set('home');
    await cart.invalidate();
    await settle();
    expect([cart.current, cart.loading, asked.length]).toEqual(['written!', false, 0]);
    page.set('cart');
    expect([cart.current, cart.loading, asked.length]).toEqual(['written!', true, 1]);
    await answer('asked');
    page.set('home');
    cart.clear();
    await settle();
    expect([cart.current, cart.loading, asked.length]).toEqual([undefined, false, 1]);
    expect([cart.begin().set('by a write'), cart.current]).toEqual([true, 'by a write']);
    stop();
  });

  test('the page is left just after clear() or invalidate(): nothing is sent', async () => {
    const { page, cart, asked, read, answer } = shop({}, true);
    const stop = read();
    await answer('one');
    cart.clear();
    expect(cart.loading).toBe(true);
    page.set('home');
    await settle();
    expect([cart.loading, asked.length]).toEqual([false, 1]);
    page.set('cart');
    expect(asked).toHaveLength(2);
    stop();
  });

  test('refetch(), load() and a focus ask for nothing while it does not hold', async () => {
    const heard = new Map<string, () => void>();
    const target = { addEventListener: (type: string, fn: () => void) => heard.set(type, fn), removeEventListener: () => {} };
    vi.stubGlobal('document', target);
    vi.stubGlobal('window', target);
    const { cart, asked, read } = shop({ refetchOnFocus: true });
    const stop = read();
    await cart.refetch();
    expect(await cart.load()).toBeUndefined();
    heard.get('online')!();
    expect([asked.length, cart.loading, cart.error]).toEqual([0, false, undefined]);
    cart.set('kept');
    expect(await cart.load()).toBe('kept');
    stop();
  });

  test('an error stays while it is off, and the next page asks again', async () => {
    const { page, cart, asked, read, answer } = shop({}, true);
    const stop = read();
    asked[0]!.fail(new Error('down'));
    await settle();
    page.set('home');
    expect(String(cart.error)).toBe('Error: down');
    page.set('cart');
    expect([String(cart.error), cart.loading]).toEqual(['Error: down', true]);
    await answer('one');
    expect([cart.current, cart.error]).toEqual(['one', undefined]);
    stop();
  });

  test('a condition that throws is the error, as a source that throws is', async () => {
    const broken = signal(true);
    const cart = resource(async () => 'x', {
      when: () => {
        if (broken.get()) throw new Error('no route');
        return true;
      },
    });
    const stop = effect(() => void cart.current);
    await settle();
    expect([String(cart.error), cart.loading]).toEqual(['Error: no route', false]);
    broken.set(false);
    await settle();
    expect([cart.current, cart.error]).toEqual(['x', undefined]);
    stop();
  });
});

describe('with a source', () => {
  test('the source is followed while it is off, so a write is for the value of now', async () => {
    const [on, id] = [signal(false), signal<string | undefined>('shirt')];
    const asked: string[] = [];
    const product = resource(
      () => id.get(),
      async (id) => (asked.push(id), `${id} asked`),
      { when: () => on.get(), staleTime: Infinity },
    );
    const stop = effect(() => void product.current);
    product.set('shirt written');
    id.set('lamp');
    expect([product.current, product.loading]).toEqual([undefined, false]);
    on.set(true);
    await settle();
    expect(product.current).toBe('lamp asked');
    id.set('shirt');
    expect(product.current).toBe('shirt written');
    // Both must hold: an idle source asks for nothing.
    id.set(undefined);
    on.set(false);
    on.set(true);
    expect([product.loading, asked]).toEqual([false, ['lamp']]);
    stop();
  });

  test('both change in one step', async () => {
    const page = signal({ name: 'home', id: 'none' });
    const asked: string[] = [];
    const product = resource(
      () => page.get().id,
      async (id) => (asked.push(id), id),
      { when: () => page.get().name === 'product' },
    );
    const stop = effect(() => void product.current);
    page.set({ name: 'product', id: 'shirt' });
    page.set({ name: 'home', id: 'none' });
    page.set({ name: 'product', id: 'lamp' });
    await settle();
    expect([product.current, asked]).toEqual(['lamp', ['shirt', 'lamp']]);
    stop();
  });
});

describe('with no reader', () => {
  test('shows what the first reader will see', async () => {
    const { page, cart, asked, read, answer } = shop();
    expect(cart.loading).toBe(false);
    page.set('cart');
    expect([cart.loading, asked.length]).toEqual([true, 0]);
    const stop = read();
    await answer('one');
    stop();
    await settle();
    page.set('home');
    expect([cart.current, cart.loading]).toEqual(['one', false]);
    cart.set('two');
    expect(cart.current).toBe('two');
    page.set('cart');
    expect([cart.current, cart.loading]).toEqual(['two', true]);
    page.set('home');
    const again = read();
    expect([cart.current, cart.loading, asked.length]).toEqual(['two', false, 1]);
    again();
  });

  test('an error of the last reader stays', async () => {
    const { page, cart, asked, read } = shop({}, true);
    const stop = read();
    asked[0]!.fail(new Error('down'));
    await settle();
    stop();
    await settle();
    page.set('home');
    expect(String(cart.error)).toBe('Error: down');
  });
});

describe('the server and hydration', () => {
  test('load() asks only when it holds, and a reader shows that nothing will come', async () => {
    vi.stubGlobal('document', undefined);
    let asked = 0;
    const off = resource(async () => ++asked, { when: () => false });
    expect([await off.load(), off.loading, off.dehydrate(), asked]).toEqual([undefined, false, undefined, 0]);
    const on = resource(async () => ++asked, { when: () => true });
    expect(on.loading).toBe(true);
    expect([await on.load(), on.dehydrate()]).toEqual([1, { key: '', data: 1 }]);
  });

  test('what hydration gave stays fresh until the first time that it holds', async () => {
    const { page, cart, asked, read } = shop({ hydrate: { key: '', data: 'of the server' } });
    const stop = read();
    page.set('cart');
    expect([cart.current, cart.loading, asked.length]).toEqual(['of the server', false, 0]);
    page.set('home');
    page.set('cart');
    expect(asked).toHaveLength(1);
    stop();
  });
});

test('the types: a fetcher alone still takes no `for`', () => {
  const { cart } = shop();
  expectTypeOf(cart).toEqualTypeOf<Resource<string, string | undefined, never>>();
  const wrong = () => {
    // @ts-expect-error there is one answer
    cart.set('x', { for: {} });
    // @ts-expect-error a function, so that it is followed
    resource(async () => 'x', { when: true });
  };
  void wrong;
});
