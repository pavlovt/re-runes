// devtools: state made by `$state` is shown in Redux DevTools, and a jump in time is applied back. The
// extension is a stub of the part of its API that is used.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { devtools } from '../src/devtools.ts';
import { Store, cart } from './sources/devtools.ts';

const tick = () => new Promise<void>((resolve) => queueMicrotask(resolve));

function stubExtension() {
  const connection = {
    init: vi.fn(),
    send: vi.fn(),
    listener: undefined as ((message: unknown) => void) | undefined,
    subscribe: vi.fn((listener: (message: unknown) => void) => {
      connection.listener = listener;
      return () => void (connection.listener = undefined);
    }),
  };
  (window as unknown as { __REDUX_DEVTOOLS_EXTENSION__?: unknown }).__REDUX_DEVTOOLS_EXTENSION__ = { connect: () => connection };
  return connection;
}

beforeEach(() => {
  delete (window as unknown as { __REDUX_DEVTOOLS_EXTENSION__?: unknown }).__REDUX_DEVTOOLS_EXTENSION__;
});
afterEach(() => vi.unstubAllEnvs());

it('shows a $state object, sends a change, and applies a jump in time', async () => {
  const connection = stubExtension();
  const stop = devtools(cart, { name: 'cart' });
  expect(connection.init).toHaveBeenCalledWith({ items: ['a'], owner: 'ann' });

  cart.items.push('b');
  await tick();
  expect(connection.send).toHaveBeenLastCalledWith({ type: 'update items' }, { items: ['a', 'b'], owner: 'ann' });

  connection.listener!({ type: 'DISPATCH', payload: { type: 'JUMP_TO_STATE' }, state: JSON.stringify({ items: ['a'], owner: 'ann' }) });
  expect(cart.items).toEqual(['a']);
  await tick();
  expect(connection.send).toHaveBeenCalledTimes(1);
  stop();
});

it('what is not shown: a class instance of this package says so', () => {
  stubExtension();
  expect(() => devtools(new Store(), { name: 'store' })).toThrow(/an object or array made by \$state\. A class instance is not shown/);
});
