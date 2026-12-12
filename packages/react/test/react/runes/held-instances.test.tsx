// An instance held in a plain field of another object is not followed, so development warns.
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi, type MockInstance } from 'vitest';
import {
  checkout,
  mixedShop,
  plainShop,
  rawShop,
  ShowCheckout,
  ShowMixed,
  ShowPlain,
  ShowRaw,
} from '../sources/held-instances.rune';

let warn: MockInstance<typeof console.warn>;
const ours = () =>
  warn.mock.calls.map((call) => String(call[0])).filter((text) => text.startsWith('re-runes:'));

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

test('a class without runes that holds an instance in a plain field', () => {
  const { rerender } = render(<ShowPlain />);
  rerender(<ShowPlain />);
  const messages = ours();
  expect(messages).toHaveLength(1);
  expect(messages[0]).toContain('`PlainShop.cart` holds a Cart');
  expect(messages[0]).toContain('$state.raw');

  // The warning is right: the component does not update.
  act(() => plainShop.cart.add());
  expect(screen.getByTestId('plain').textContent).toBe('0');
});

test('a class with runes that holds an instance in a plain field', () => {
  render(<ShowMixed />);
  const messages = ours();
  expect(messages).toHaveLength(1);
  expect(messages[0]).toContain('`MixedShop.cart` holds a Cart');

  act(() => mixedShop.cart.add());
  expect(screen.getByTestId('mixed').textContent).toBe('shop 0');
});

test('a $derived field that reads an instance through a plain field', () => {
  render(<ShowCheckout />);
  const messages = ours();
  expect(messages).toHaveLength(1);
  expect(messages[0]).toContain('`Checkout.cart` holds a Cart');

  act(() => checkout.cart.add());
  expect(screen.getByTestId('checkout').textContent).toBe('false');
});

test('a $state.raw field is followed, and does not warn', () => {
  render(<ShowRaw />);
  act(() => rawShop.cart.add());
  expect(screen.getByTestId('raw').textContent).toBe('1');
  expect(ours()).toEqual([]);
});
