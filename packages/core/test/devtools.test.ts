// @vitest-environment jsdom
// devtools: state shown in Redux DevTools, and a jump in time applied back. The
// extension is a stub of the part of its API that is used.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { batch, effect } from '../src/graph';
import { derivedField, field, rawField, snapshot, state } from '../src/proxy';
import { ReactiveMap, ReactiveSet } from '../src/reactivity';
import { devtools } from '../src/devtools';

type Listener = (message: unknown) => void;

function stubExtension() {
  const connection = {
    init: vi.fn(),
    send: vi.fn(),
    listener: undefined as Listener | undefined,
    subscribe: vi.fn((listener: Listener) => {
      connection.listener = listener;
      return () => void (connection.listener = undefined);
    }),
  };
  const connect = vi.fn(() => connection);
  (window as unknown as { __REDUX_DEVTOOLS_EXTENSION__?: unknown }).__REDUX_DEVTOOLS_EXTENSION__ = { connect };
  /** What the extension sends when the user jumps in time. */
  const dispatch = (type: string, shown?: unknown) =>
    connection.listener!({
      type: 'DISPATCH',
      payload: { type },
      state: shown === undefined ? undefined : JSON.stringify(shown),
    });
  return { connect, connection, dispatch };
}

const tick = () => new Promise<void>((resolve) => queueMicrotask(resolve));
/** The proxy of a `$state` object. */
const make = <T extends object>(value: T): T => state(value).get();

beforeEach(() => {
  delete (window as unknown as { __REDUX_DEVTOOLS_EXTENSION__?: unknown }).__REDUX_DEVTOOLS_EXTENSION__;
});
afterEach(() => vi.unstubAllEnvs());

test('connects under its name and starts from the state it has', () => {
  const ext = stubExtension();
  const cart = make({ items: ['a'], owner: 'ann' });
  devtools(cart, { name: 'cart' })();
  expect(ext.connect).toHaveBeenCalledWith({ name: 'cart' });
  expect(ext.connection.init).toHaveBeenCalledWith({ items: ['a'], owner: 'ann' });
  expect(ext.connection.send).not.toHaveBeenCalled();
});

test('sends a snapshot after a change, named by what changed, once for changes made together', async () => {
  const ext = stubExtension();
  const cart = make({ items: ['a'], owner: 'ann' });
  const stop = devtools(cart, { name: 'cart' });

  cart.items.push('b');
  await tick();
  expect(ext.connection.send).toHaveBeenCalledTimes(1);
  expect(ext.connection.send).toHaveBeenLastCalledWith({ type: 'update items' }, { items: ['a', 'b'], owner: 'ann' });

  // Several writes in one go, also outside a batch: one entry.
  cart.owner = 'bob';
  cart.items.push('c');
  batch(() => cart.items.pop());
  await tick();
  expect(ext.connection.send).toHaveBeenCalledTimes(2);
  expect(ext.connection.send).toHaveBeenLastCalledWith(
    { type: 'update owner' },
    { items: ['a', 'b'], owner: 'bob' },
  );

  stop();
  cart.owner = 'cy';
  await tick();
  expect(ext.connection.send).toHaveBeenCalledTimes(2);
});

test('the snapshot sent is plain data', async () => {
  const ext = stubExtension();
  const cart = make({ items: [{ id: 1 }] });
  devtools(cart, { name: 'cart' });
  cart.items[0]!.id = 2;
  await tick();
  const sent = ext.connection.send.mock.calls[0]![1] as typeof cart;
  expect(sent).toEqual({ items: [{ id: 2 }] });
  expect(sent).not.toBe(cart);
});

test('a jump in time sets the state, and is not sent back', async () => {
  const ext = stubExtension();
  const cart = make({ items: ['a'], owner: 'ann', extra: 1 });
  devtools(cart, { name: 'cart' });
  cart.items.push('b');
  await tick();
  ext.connection.send.mockClear();

  ext.dispatch('JUMP_TO_STATE', { items: ['a'], owner: 'ann' });
  await tick();
  expect(snapshot(cart)).toEqual({ items: ['a'], owner: 'ann' });
  expect(ext.connection.send).not.toHaveBeenCalled();

  // A change after the jump is sent as usual.
  cart.owner = 'bob';
  await tick();
  expect(ext.connection.send).toHaveBeenCalledWith({ type: 'update owner' }, { items: ['a'], owner: 'bob' });
});

test('a jump reaches what reads the state in one update', () => {
  const ext = stubExtension();
  const cart = make({ items: ['a'], owner: 'ann' });
  devtools(cart, { name: 'cart' });
  let runs = 0;
  effect(() => {
    runs++;
    void (cart.items.length + cart.owner.length);
  });
  runs = 0;
  ext.dispatch('JUMP_TO_ACTION', { items: ['a', 'b', 'c'], owner: 'bobby' });
  expect(runs).toBe(1);
});

test('an array can be shown too', async () => {
  const ext = stubExtension();
  const list = make(['a', 'b']);
  devtools(list, { name: 'list' });
  list.push('c');
  await tick();
  expect(ext.connection.send).toHaveBeenLastCalledWith({ type: 'update' }, ['a', 'b', 'c']);
  ext.dispatch('JUMP_TO_STATE', ['z']);
  expect(snapshot(list)).toEqual(['z']);
});

// A class with rune fields, written as the transform writes it.
class Todo {
  #done = field(this, 'done', false);
  get done() {
    return this.#done.get();
  }
  set done(value) {
    this.#done.set(value);
  }
  #text = field(this, 'text', 'milk');
  get text() {
    return this.#text.get();
  }
  set text(value) {
    this.#text.set(value);
  }
}

test('an instance of a class with rune fields can be shown too', async () => {
  const ext = stubExtension();
  const todo = new Todo();
  devtools(todo, { name: 'todo' });
  expect(ext.connection.init).toHaveBeenCalledWith({ done: false, text: 'milk' });
  todo.done = true;
  await tick();
  expect(ext.connection.send).toHaveBeenLastCalledWith({ type: 'update done' }, { done: true, text: 'milk' });
  ext.dispatch('JUMP_TO_STATE', { done: false, text: 'bread' });
  expect(todo.done).toBe(false);
  expect(todo.text).toBe('bread');
});

test('reset, commit and rollback', async () => {
  const ext = stubExtension();
  const cart = make({ n: 1 });
  devtools(cart, { name: 'cart' });
  cart.n = 2;
  await tick();
  ext.connection.init.mockClear();

  ext.dispatch('COMMIT');
  expect(ext.connection.init).toHaveBeenLastCalledWith({ n: 2 });
  cart.n = 3;
  await tick();
  ext.dispatch('ROLLBACK', { n: 2 });
  expect(snapshot(cart)).toEqual({ n: 2 });
  expect(ext.connection.init).toHaveBeenLastCalledWith({ n: 2 });
  ext.dispatch('RESET');
  expect(snapshot(cart)).toEqual({ n: 1 });
  expect(ext.connection.init).toHaveBeenLastCalledWith({ n: 1 });
});

test('messages it does not know, and text that is not JSON, change nothing', () => {
  const ext = stubExtension();
  const cart = make({ n: 1 });
  devtools(cart, { name: 'cart' });
  ext.connection.listener!({ type: 'ACTION', payload: '{}' });
  ext.connection.listener!({ type: 'DISPATCH', payload: { type: 'IMPORT_STATE' } });
  ext.connection.listener!({ type: 'DISPATCH', payload: { type: 'JUMP_TO_STATE' }, state: '{oops' });
  expect(snapshot(cart)).toEqual({ n: 1 });
});

test('stopping disconnects from the extension', () => {
  const ext = stubExtension();
  const stop = devtools(make({ n: 1 }), { name: 'cart' });
  expect(ext.connection.listener).toBeDefined();
  stop();
  expect(ext.connection.listener).toBeUndefined();
});

test('does nothing without the extension, and in production', () => {
  const cart = make({ n: 1 });
  expect(() => devtools(cart, { name: 'cart' })()).not.toThrow();

  const ext = stubExtension();
  vi.stubEnv('NODE_ENV', 'production');
  devtools(cart, { name: 'cart' })();
  expect(ext.connect).not.toHaveBeenCalled();
});

test('a value that is not state is an error that says what to pass', () => {
  expect(() => devtools({ n: 1 }, { name: 'plain' })).toThrow(/devtools\(state\) needs state/);
});

test('jump in time skips getter-only and non-writable properties', () => {
  class Counter {
    #count = field(this, 'count', 1);
    get count() {
      return this.#count.get();
    }
    set count(v: number) {
      this.#count.set(v);
    }
    #doubled = derivedField(this, 'doubled', () => this.count * 2);
    get doubled() {
      return this.#doubled.get();
    }
  }
  const ext = stubExtension();
  const counter = new Counter();
  devtools(counter, { name: 'counter' });
  counter.count = 5;
  expect(() => ext.dispatch('JUMP_TO_STATE', { count: 2, doubled: 4 })).not.toThrow();
  expect(counter.count).toBe(2);
  expect(counter.doubled).toBe(4);
});

test('RESET does not share mutable references with initial', () => {
  class Box {
    #items = rawField(this, 'items', ['a']);
    get items() {
      return this.#items.get();
    }
    set items(v: string[]) {
      this.#items.set(v);
    }
  }
  const ext = stubExtension();
  const box = new Box();
  devtools(box, { name: 'box' });
  ext.dispatch('RESET');
  box.items.push('mutated');
  ext.dispatch('RESET');
  expect(box.items).toEqual(['a']);
});

test('stop cancels pending microtask sends and ignores late messages', async () => {
  const ext = stubExtension();
  // Simulate an extension whose subscribe does not remove the listener on unsubscribe.
  let lateListener: Listener | undefined;
  ext.connection.subscribe.mockImplementation((listener: Listener) => {
    lateListener = listener;
    return () => undefined;
  });

  const cart = make({ n: 1 });
  const stop = devtools(cart, { name: 'cart' });
  cart.n = 2;
  stop();
  await tick();
  expect(ext.connection.send).not.toHaveBeenCalled();

  // Late message after stop must not mutate state.
  lateListener!({ type: 'DISPATCH', payload: { type: 'JUMP_TO_STATE' }, state: JSON.stringify({ n: 99 }) });
  expect(cart.n).toBe(2);
});

test('changed handles BigInt, cycles, Date, RegExp, Map, Set, and NaN', async () => {
  const ext = stubExtension();
  const store = make({
    big: 1n,
    re: /a/,
    map: new ReactiveMap([['k', 1]]),
    set: new ReactiveSet([1]),
    when: new Date(1000),
    nan: Number.NaN,
    self: null as unknown,
  });
  store.self = store;
  const stop = devtools(store, { name: 'complex' });

  store.big = 2n;
  await tick();
  expect(ext.connection.send).toHaveBeenLastCalledWith({ type: 'update big' }, expect.anything());

  store.re = /b/;
  await tick();
  expect(ext.connection.send).toHaveBeenLastCalledWith({ type: 'update re' }, expect.anything());

  store.map.set('k', 2);
  await tick();
  expect(ext.connection.send).toHaveBeenLastCalledWith({ type: 'update map' }, expect.anything());

  store.set.add(2);
  await tick();
  expect(ext.connection.send).toHaveBeenLastCalledWith({ type: 'update set' }, expect.anything());

  store.when = new Date(2000);
  await tick();
  expect(ext.connection.send).toHaveBeenLastCalledWith({ type: 'update when' }, expect.anything());

  stop();
});

test('applyState does not write __proto__ or take inherited keys of a message', async () => {
  const { applyState } = await import('../src/devtools');
  const target: Record<string, unknown> = { a: 1, b: 2 };
  const message = JSON.parse('{"a": 5, "__proto__": {"polluted": true}}') as object;
  Object.setPrototypeOf(message, { b: 9 });
  applyState(target, message);
  expect(target.a).toBe(5);
  expect(Object.getPrototypeOf(target)).toBe(Object.prototype);
  expect(target.polluted).toBeUndefined();
  expect('b' in target).toBe(false);
});

// SEC-5 of the audit of 0.13.0: `splice(0, n, ...next)` is more arguments than a call can take.
test('applyState takes an array that is too long to spread', async () => {
  const { applyState } = await import('../src/devtools');
  const next = Array.from({ length: 500_000 }, (_, i) => i);
  const target = [9, 9, 9];
  applyState(target, next);
  expect(target.length).toBe(500_000);
  expect(target[0]).toBe(0);
  expect(target[499_999]).toBe(499_999);
  applyState(target, [1]);
  expect(target).toEqual([1]);
});
