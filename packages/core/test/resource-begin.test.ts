// An ordered write: `begin()` of a resource and of a group.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { effect, signal } from '../src/graph';
import { resource, resourceGroup, type Resource, type ResourceWrite } from '../src/reactivity';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function shop(options: { max?: number } = {}) {
  const visitor = resourceGroup('visitor');
  const id = signal<string | undefined>('shirt');
  let asked = 0;
  const cart = resource(async () => `asked ${++asked}`, { staleTime: Infinity, groups: [visitor] });
  const product = resource(
    () => id.get(),
    async (id) => `${id} of the server`,
    { staleTime: Infinity, groups: [visitor], ...options },
  );
  return { visitor, id, cart, product, asked: () => asked };
}

beforeEach(() => vi.stubGlobal('document', {}));
afterEach(() => vi.unstubAllGlobals());

describe('begin() of a resource', () => {
  test('answers in the order they were sent are all written', () => {
    const { cart } = shop();
    const [first, second] = [cart.begin(), cart.begin()];
    expect(first.set('one')).toBe(true);
    expect(cart.current).toBe('one');
    expect(second.set('two')).toBe(true);
    expect(cart.current).toBe('two');
  });

  test('a late answer of an older write is refused', async () => {
    const { cart, asked } = shop();
    const stop = effect(() => void cart.current);
    await settle();
    const [first, second] = [cart.begin(), cart.begin()];
    expect(second.set('two')).toBe(true);
    expect(first.set('one')).toBe(false);
    expect([cart.current, cart.loading, asked()]).toEqual(['two', false, 1]);
    // It is refused, not cleared: the visitor is still here.
    expect(first.cleared).toBe(false);
    stop();
  });

  test('a refused write does not drop the request that asks what is true', async () => {
    const { cart, asked } = shop();
    const stop = effect(() => void cart.current);
    await settle();
    const [first, second] = [cart.begin(), cart.begin()];
    second.set('two');
    const done = cart.invalidate();
    expect(first.set('one')).toBe(false);
    await done;
    expect([cart.current, asked()]).toEqual(['asked 2', 2]);
    stop();
  });

  test('a newer write that failed, or is still under way, refuses nothing', () => {
    const { cart } = shop();
    const first = cart.begin();
    cart.begin();
    expect(first.set('one')).toBe(true);
    expect(cart.current).toBe('one');
  });

  test('a write may write twice, and a plain set() or update() is not counted', () => {
    const { cart } = shop();
    const [first, second] = [cart.begin(), cart.begin()];
    // Shown before the request, which the older answer must not undo.
    expect(second.set('hoped')).toBe(true);
    expect(first.set('one')).toBe(false);
    cart.set('by hand');
    cart.update((text) => `${text}!`);
    expect(cart.current).toBe('by hand!');
    expect(second.set('two')).toBe(true);
    expect(cart.current).toBe('two');
  });

  // docs/resource.md, "Writing data": what puts back the old answer, and what takes back one change.
  test('putting back what was there undoes an update() made meanwhile, and taking it back with update() does not', () => {
    const list = resource(async () => ['a'], { initial: ['a'], staleTime: Infinity });
    const write = list.begin();
    const before = list.current;
    write.set(['a, saving']);
    list.update((now) => [...now, 'pushed']);
    list.update((now) => now.map((item) => (item === 'a, saving' ? 'a' : item)));
    expect(list.current).toEqual(['a', 'pushed']);
    expect(write.set(before)).toBe(true);
    expect(list.current).toEqual(['a']);
    // A write that shows its own change with update() is not refused for it.
    const next = list.begin();
    list.update((now) => [...now, 'b, saving']);
    expect(next.set(['a', 'b'])).toBe(true);
  });

  test('is refused after clear(), also when nothing was written, and one that begins then is not', async () => {
    const { cart } = shop();
    const old = cart.begin();
    cart.clear();
    expect([old.cleared, old.set('of the visitor who left'), cart.current]).toEqual([true, false, undefined]);
    const next = cart.begin();
    expect([next.cleared, next.set('mine'), cart.current]).toEqual([false, true, 'mine']);
    // Asked for again by the refused one, it does not bring the old answer back.
    await cart.invalidate();
    expect(old.set('of the visitor who left')).toBe(false);
  });

  test('invalidate() refuses nothing: the answer is what is shown, with no request', async () => {
    const { cart, asked } = shop();
    const stop = effect(() => void cart.current);
    await settle();
    const write = cart.begin();
    void cart.invalidate();
    expect(write.set('one')).toBe(true);
    await settle();
    expect([cart.current, asked()]).toEqual(['one', 1]);
    stop();
  });

  test('the methods work alone', () => {
    const { cart } = shop();
    const { set } = cart.begin();
    expect(set('one')).toBe(true);
    expect(cart.current).toBe('one');
  });
});

describe('with a source', () => {
  test('each source value has an order of its own', () => {
    const { id, product } = shop();
    const [first, second, third] = [product.begin(), product.begin(), product.begin()];
    expect(second.set('lamp 2', { for: 'lamp' })).toBe(true);
    expect(first.set('shirt 1', { for: 'shirt' })).toBe(true);
    expect(first.set('lamp 1', { for: 'lamp' })).toBe(false);
    expect(third.set('lamp 3', { for: 'lamp' })).toBe(true);
    expect(product.current).toBe('shirt 1');
    id.set('lamp');
    expect(product.current).toBe('lamp 3');
  });

  test('writes nothing for a value that means "do not fetch", and says so', () => {
    const { product } = shop();
    expect(product.begin().set('lamp', { for: undefined as unknown as string })).toBe(false);
    expect(product.current).toBeUndefined();
  });

  test('without `for`, which only loose types allow, it is for the source value of now', () => {
    const { id, product } = shop();
    const loose: Resource<string> = product;
    const [first, second] = [loose.begin(), loose.begin()];
    id.set('lamp');
    expect(second.set('lamp 2')).toBe(true);
    expect(first.set('lamp 1', { for: 'lamp' })).toBe(false);
    expect(product.current).toBe('lamp 2');
  });

  test('what it remembers is limited by `max`, and an old write is refused when that is not known any more', () => {
    const { product } = shop({ max: 2 });
    const [first, second, third, fourth] = [product.begin(), product.begin(), product.begin(), product.begin()];
    second.set('a 2', { for: 'a' });
    third.set('b 3', { for: 'b' });
    fourth.set('c 4', { for: 'c' });
    // Nobody knows that `a` was written by the second.
    expect(first.set('a 1', { for: 'a' })).toBe(false);
    expect(second.set('a 2', { for: 'a' })).toBe(true);
    expect(product.begin().set('a 5', { for: 'a' })).toBe(true);
  });
});

describe('begin() of a group', () => {
  test('one write for several resources, each with its own order', () => {
    const { visitor, cart, product } = shop();
    const [first, second] = [visitor.begin(), visitor.begin()];
    expect(second.set(cart, 'cart 2')).toBe(true);
    expect([first.set(cart, 'cart 1'), first.set(product, 'shirt 1', { for: 'shirt' })]).toEqual([false, true]);
    expect([cart.current, product.current]).toEqual(['cart 2', 'shirt 1']);
  });

  test('the writes of a group and of a resource are in one order', () => {
    const { visitor, cart } = shop();
    const [one, two, three, four] = [visitor.begin(), cart.begin(), visitor.begin(), cart.begin()];
    expect(two.set('two')).toBe(true);
    expect(one.set(cart, 'one')).toBe(false);
    expect(three.set(cart, 'three')).toBe(true);
    expect(two.set('two')).toBe(false);
    expect(four.set('four')).toBe(true);
    expect(cart.current).toBe('four');
  });

  test('clear() of the group refuses both kinds, for a resource that is no member too', () => {
    const { visitor, cart } = shop();
    const other = resource(async () => 'x');
    const [group, own] = [visitor.begin(), cart.begin()];
    visitor.clear();
    expect([group.cleared, own.cleared]).toEqual([true, true]);
    expect([group.set(cart, 'old'), own.set('old'), group.set(other, 'old')]).toEqual([false, false, false]);
    expect([cart.current, other.current]).toEqual([undefined, undefined]);
    expect(visitor.begin().set(cart, 'new')).toBe(true);
  });

  test('clear() of one resource refuses the write there, and not for the others', () => {
    const { visitor, cart, product } = shop();
    const write = visitor.begin();
    product.clear();
    expect([write.cleared, write.set(product, 'old', { for: 'shirt' }), write.set(cart, 'one')]).toEqual([false, false, true]);
  });

  test('a member whose clear() fails does not let a write through', () => {
    const { visitor, cart } = shop();
    vi.spyOn(cart, 'clear').mockImplementation(() => {
      throw new Error('no');
    });
    const write = visitor.begin();
    expect(() => visitor.clear()).toThrow('no');
    expect(write.set(cart, 'old')).toBe(false);
  });

  test('on the server a clear() of the group, which is shared, refuses nothing of another request', () => {
    vi.stubGlobal('document', undefined);
    const { visitor } = shop();
    const mine = resource(async () => 'x');
    const write = visitor.begin();
    visitor.clear();
    expect([write.cleared, write.set(mine, 'mine'), mine.dehydrate()?.data]).toEqual([false, true, 'mine']);
    const own = mine.begin();
    mine.clear();
    expect(own.set('old')).toBe(false);
  });
});

test('a write of a group from another copy of the package is refused with a reason, since each copy counts for itself', () => {
  const { cart } = shop();
  expect(() => cart._write({}, 99, 'x')).toThrow('two copies of @re-runes/core');
  expect(cart.current).toBeUndefined();
});

/** The sample of the docs, run with a list and a request that the test answers. */
function sample(name: string, scope: Record<string, unknown>) {
  const page = readFileSync(new URL('../../../docs/resource.md', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const code = new RegExp(`file=${name}\\n([\\s\\S]*?)\n\`\`\``).exec(page)![1]!.replace(/^import .*$/gm, '').replaceAll('export ', '');
  const { outputText } = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } });
  return new Function(...Object.keys(scope), `${outputText}\nreturn toggle;`)(...Object.values(scope)) as (todo: object) => Promise<void>;
}

test('the optimistic update of the docs does not bring the list back after a sign-out', async () => {
  const filter = { status: 'all' };
  let answered: { id: number; done: boolean }[] = [{ id: 1, done: false }];
  const todos = resource(() => filter.status, async () => answered, { staleTime: Infinity });
  const stop = effect(() => void todos.current);
  await settle();
  let fail!: (error: unknown) => void;
  const updateTodo = () => new Promise((_, no) => (fail = no));
  const toggle = sample('toggle.ts', { todos, filter, updateTodo });

  const first = toggle({ id: 1, done: false });
  expect(todos.current).toEqual([{ id: 1, done: true }]);
  fail(new Error('down'));
  // Before the lists are fetched again.
  await Promise.resolve();
  await Promise.resolve();
  expect(todos.current).toEqual([{ id: 1, done: false }]);
  await expect(first).rejects.toThrow('down');

  const second = toggle({ id: 1, done: false });
  answered = [];
  const seen: unknown[] = [];
  todos.clear();
  const stopSeen = effect(() => void seen.push(todos.current));
  fail(new Error('down'));
  await expect(second).rejects.toThrow('down');
  await settle();
  expect(seen.flat()).not.toContainEqual({ id: 1, done: false });
  expect(todos.current).toEqual([]);
  stop();
  stopSeen();
});

test('is typed by the source: `for` is needed where the source may have moved', () => {
  const { visitor, cart, product } = shop();
  expectTypeOf(product.begin()).toEqualTypeOf<ResourceWrite<string, string>>();
  const loose: Resource<string> = product;
  const wrong = () => {
    // @ts-expect-error the source may be another by then
    product.begin().set('x');
    // @ts-expect-error a number is no id
    product.begin().set('x', { for: 1 });
    // @ts-expect-error a fetcher alone has one answer
    cart.begin().set('x', { for: 'x' });
    // @ts-expect-error not what the resource holds
    visitor.begin().set(cart, 1);
    // @ts-expect-error the source may be another by then
    visitor.begin().set(product, 'x');
    loose.begin().set('x');
    loose.begin().set('x', { for: 'x' });
    visitor.begin().set(loose, 'x');
  };
  void wrong;
});
