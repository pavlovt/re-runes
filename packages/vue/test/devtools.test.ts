// devtools: state shown in Redux DevTools, and a jump in time applied back. The extension is a stub
// of the part of its API that is used.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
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
    connection.listener!({ type: 'DISPATCH', payload: { type }, state: shown === undefined ? undefined : JSON.stringify(shown) });
  return { connect, connection, dispatch };
}

const tick = () => new Promise<void>((resolve) => queueMicrotask(resolve));

beforeEach(() => {
  delete (window as unknown as { __REDUX_DEVTOOLS_EXTENSION__?: unknown }).__REDUX_DEVTOOLS_EXTENSION__;
});
afterEach(() => vi.unstubAllEnvs());

describe('devtools', () => {
  it('connects under its name and starts from the state it has', () => {
    const ext = stubExtension();
    devtools(reactive({ items: ['a'], owner: 'ann' }), { name: 'cart' })();
    expect(ext.connect).toHaveBeenCalledWith({ name: 'cart' });
    expect(ext.connection.init).toHaveBeenCalledWith({ items: ['a'], owner: 'ann' });
    expect(ext.connection.send).not.toHaveBeenCalled();
  });

  it('sends a snapshot after a change, named by what changed, once for changes made together', async () => {
    const ext = stubExtension();
    const cart = reactive({ items: ['a'], owner: 'ann' });
    const stop = devtools(cart, { name: 'cart' });

    cart.items.push('b');
    await tick();
    expect(ext.connection.send).toHaveBeenCalledTimes(1);
    expect(ext.connection.send).toHaveBeenLastCalledWith({ type: 'update items' }, { items: ['a', 'b'], owner: 'ann' });

    cart.owner = 'bob';
    cart.items.push('c');
    cart.items.pop();
    await tick();
    expect(ext.connection.send).toHaveBeenCalledTimes(2);
    expect(ext.connection.send).toHaveBeenLastCalledWith({ type: 'update owner' }, { items: ['a', 'b'], owner: 'bob' });

    stop();
    cart.owner = 'cy';
    await tick();
    expect(ext.connection.send).toHaveBeenCalledTimes(2);
  });

  it('a jump in time sets the state in place, and is not sent back as a change', async () => {
    const ext = stubExtension();
    const cart = reactive({ items: ['a'], owner: 'ann' });
    devtools(cart, { name: 'cart' });
    cart.items.push('b');
    await tick();

    ext.dispatch('JUMP_TO_STATE', { items: ['a'], owner: 'ann' });
    expect(cart.items).toEqual(['a']);
    await tick();
    expect(ext.connection.send).toHaveBeenCalledTimes(1);
  });

  it('rollback and commit start the list again, and reset goes back to the first state without sharing it', async () => {
    const ext = stubExtension();
    const cart = reactive({ items: ['a'], owner: 'ann' });
    devtools(cart, { name: 'cart' });
    cart.items.push('b');
    await tick();

    ext.dispatch('COMMIT');
    expect(ext.connection.init).toHaveBeenLastCalledWith({ items: ['a', 'b'], owner: 'ann' });

    cart.owner = 'bob';
    await tick();
    ext.dispatch('ROLLBACK', { items: ['a', 'b'], owner: 'ann' });
    expect(cart.owner).toBe('ann');

    ext.dispatch('RESET');
    expect(cart.items).toEqual(['a']);
    cart.items.push('mutated');
    ext.dispatch('RESET');
    expect(cart.items).toEqual(['a']);
  });

  it('refuses what is not made by $state, and does nothing without the extension', () => {
    expect(() => devtools({ items: [] }, { name: 'x' })).toThrow(/needs state: an object or array made by \$state/);
    expect(devtools(reactive({}), { name: 'x' })).toBeTypeOf('function');
  });
});
