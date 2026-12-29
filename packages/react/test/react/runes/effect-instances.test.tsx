// An effect that uses an instance runs again when what it read of it changes, not after every change of it: render sees
// a new view of an instance after each, which is no other instance (M62).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import {
  Assigned,
  Built,
  Counter,
  Labels,
  List,
  Opens,
  OpensBeforePaint,
  Parent,
} from '../sources/effect-instances';
import { Search, ShopProvider, log, shop } from '../sources/effect-instances.rune';

const hits = () => screen.getByTestId('hits').textContent;
const change = (fn: (search: Search) => void) => act(() => fn(shop.search));

beforeEach(() => {
  shop.search = new Search();
  log.length = 0;
});

test('an effect that calls a method which reads no state is not run by a change of the instance', () => {
  const { unmount } = render(<Opens />);
  expect(log).toEqual(['open']);
  change((search) => (search.hits = 7));
  expect(hits()).toBe('7');
  change((search) => (search.text = 'a'));
  expect(log).toEqual(['open']);
  unmount();
  expect(log).toEqual(['open', 'close']);
});

test('the same before the browser paints, with an instance from a context store', () => {
  const { unmount } = render(<ShopProvider><OpensBeforePaint /></ShopProvider>);
  change((search) => (search.hits = 7));
  expect(hits()).toBe('7');
  expect(log).toEqual(['open']);
  unmount();
});

test('an effect runs again for what a method read, and for another instance', () => {
  const { unmount } = render(<ShopProvider><Labels /></ShopProvider>);
  expect(log).toEqual(['text ']);
  change((search) => (search.hits = 7));
  expect(hits()).toBe('7');
  expect(log).toEqual(['text ']);
  change((search) => (search.text = 'a'));
  expect(log).toEqual(['text ', 'text a']);

  const other = new Search();
  other.text = 'other';
  act(() => void (shop.search = other));
  expect(log.slice(2)).toEqual(['text other']);
  change((search) => (search.text = 'b'));
  expect(log.slice(3)).toEqual(['text b']);
  unmount();
});

test('the same for an instance that came as a prop, beside a prop that changes', () => {
  const { unmount } = render(<Parent />);
  expect(log).toEqual(['text  1']);
  change((search) => (search.hits = 7));
  expect(hits()).toBe('7');
  expect(log).toEqual(['text  1']);
  fireEvent.click(screen.getByTestId('limit'));
  change((search) => (search.text = 'a'));
  expect(log).toEqual(['text  1', 'text  2', 'text a 2']);
  unmount();
});

test('the same for an instance in an object that the component builds', () => {
  const { unmount } = render(<Built />);
  change((search) => (search.hits = 7));
  expect(hits()).toBe('7');
  expect(log).toEqual(['text ']);
  change((search) => (search.text = 'a'));
  expect(log).toEqual(['text ', 'text a']);
  unmount();
});

test('an effect that reads the instance through a $derived follows the $derived of now', () => {
  const { unmount } = render(<Assigned />);
  change((search) => (search.hits = 7));
  log.length = 0;
  fireEvent.click(screen.getByTestId('hits'));
  expect(log).toEqual(['mine']);
  change((search) => (search.text = 'a'));
  expect(log).toEqual(['mine', 'text a']);
  unmount();
});

test('an object with getters that a factory made', () => {
  const { unmount } = render(<Counter />);
  expect(log).toEqual(['start', 'count 0']);
  fireEvent.click(screen.getByTestId('other'));
  expect(screen.getByTestId('other').textContent).toBe('0 1');
  expect(log).toEqual(['start', 'count 0']);
  fireEvent.click(screen.getByTestId('add'));
  expect(log).toEqual(['start', 'count 0', 'count 1']);
  unmount();
});

test('a $state object that a factory made', () => {
  const { unmount } = render(<List />);
  expect(log).toEqual(['items 1']);
  fireEvent.click(screen.getByTestId('other'));
  expect(screen.getByTestId('other').textContent).toBe('1 x');
  expect(log).toEqual(['items 1']);
  fireEvent.click(screen.getByTestId('add'));
  expect(log).toEqual(['items 1', 'items 2']);
  unmount();
});
