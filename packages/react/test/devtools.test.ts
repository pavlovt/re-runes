// @vitest-environment jsdom
// devtools: state shown in Redux DevTools, and a jump in time applied back. The
// extension is a stub of the part of its API that is used.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { batch, effect } from '../src/core/graph';
import { field, snapshot, state } from '../src/core/proxy';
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
