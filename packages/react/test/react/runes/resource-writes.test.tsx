// `update`, `for` and `resourceGroup` as a component shows them, and `searchParam` with a router (M62). What they do is
// tested in packages/core/test/resource-writes.test.ts.
import { act, render, screen } from '@testing-library/react';
import { useInsertionEffect } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Page, Product, Wishes } from '../sources/resource-writes';
import { asked, cart, product, route, visitor, wishes } from '../sources/resource-writes.rune';

const text = (id: string) => screen.getByTestId(id).textContent;

test('a pushed part, a late answer of a write, and a group', async () => {
  await act(async () => void render(<Product />));
  expect(text('product')).toBe('shirt 5, cart 1');
  act(() => product.update((current) => ({ ...current, stock: 4 })));
  expect(text('product')).toBe('shirt 4, cart 1');

  await act(async () => void (route.id = 'lamp'));
  act(() => product.set({ id: 'shirt', stock: 1 }, { for: 'shirt' }));
  expect(text('product')).toBe('lamp 5, cart 1');
  await act(async () => void (route.id = 'shirt'));
  expect(text('product')).toBe('shirt 1, cart 1');

  asked.length = 0;
  await act(async () => {
    void visitor.invalidate();
    // What the write answered is not asked for again.
    cart.set({ lines: 2 });
  });
  expect(text('product')).toBe('shirt 5, cart 2');
  expect(asked).toEqual(['shirt']);
  act(() => {
    visitor.clear();
    expect(cart.current).toBeUndefined();
  });
  await act(async () => {});
  expect(text('product')).toBe('shirt 5, cart 1');

  // Two writes whose answers come in the other order, and one of a visitor who leaves.
  const [first, second] = [visitor.begin(), cart.begin()];
  act(() => {
    expect(second.set({ lines: 4 })).toBe(true);
    expect(first.set(cart, { lines: 3 })).toBe(false);
    expect(first.set(product, { id: 'shirt', stock: 2 }, { for: 'shirt' })).toBe(true);
  });
  expect(text('product')).toBe('shirt 2, cart 4');
  const left = visitor.begin();
  await act(async () => {
    visitor.clear();
    expect([left.cleared, left.set(cart, { lines: 9 })]).toEqual([true, false]);
  });
  expect(text('product')).toBe('shirt 5, cart 1');

  // The browser shows the page again from its back/forward cache.
  act(() => cart.set({ lines: 8 }));
  await act(async () => void window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })));
  expect(text('product')).toBe('shirt 5, cart 1');
});

test('a resource asks only while `when` holds', async () => {
  route.id = 'shirt';
  asked.length = 0;
  const { unmount } = render(<Wishes />);
  await act(async () => {});
  expect([text('wishes'), asked]).toEqual(['none', []]);
  await act(async () => void (route.id = 'wishes'));
  expect([text('wishes'), asked]).toEqual(['1', ['wishes']]);
  await act(async () => {
    route.id = 'shirt';
    wishes.clear();
    wishes.set(5);
  });
  expect([text('wishes'), asked]).toEqual(['5', ['wishes']]);
  unmount();
});

const listeners = new Set<() => void>();
beforeEach(() => {
  (globalThis as { navigation?: unknown }).navigation = {
    addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => void listeners.delete(fn),
  };
});
afterEach(() => void delete (globalThis as { navigation?: unknown }).navigation);

test('a router that changes the entry while React commits', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  function Router({ url }: { url: string }) {
    useInsertionEffect(() => {
      window.history.pushState(null, '', url);
      listeners.forEach((fn) => fn());
    }, [url]);
    return <Page />;
  }
  window.history.replaceState(null, '', '/list?page=2');
  const { rerender, unmount } = render(<Router url="/list?page=2" />);
  expect(text('page')).toBe('2');
  await act(async () => rerender(<Router url="/list?page=3" />));
  expect(text('page')).toBe('3');
  expect(error).not.toHaveBeenCalled();
  error.mockRestore();
  unmount();
  expect(listeners.size).toBe(0);
  window.history.replaceState(null, '', '/');
});
