// A resource in a `#private` rune field starts when a component reads it through a getter or a method (M62).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { asked } from '../sources/hidden-resource.rune';
import {
  Doubled,
  FirstOfStores,
  Holder,
  Inside,
  Later,
  LaterOfStores,
  List,
  Parts,
  Passes,
  SecondOfStores,
  Unfollowed,
} from '../sources/hidden-resource';

const text = (id: string) => screen.getByTestId(id).textContent;
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

beforeEach(() => void (asked.length = 0));

test('a component that reads only the holder starts none of them', async () => {
  const { unmount } = render(<Holder />);
  await settle();
  expect(asked).toEqual([]);
  unmount();
});

test('the one that a component reads is fetched and shown, and no other', async () => {
  const { unmount } = render(<StrictMode><List /></StrictMode>);
  expect(text('list')).toBe('loading');
  await settle();
  expect(text('list')).toBe('list!');
  expect(asked).toEqual(['list']);
  unmount();
});

test('one that a component reads after it was mounted', async () => {
  const { unmount } = render(<Later />);
  await settle();
  expect(asked).toEqual([]);
  fireEvent.click(screen.getByTestId('later'));
  await settle();
  expect(text('later')).toBe('0 late!');
  expect(asked).toEqual(['late']);
  unmount();
});

test('what a hidden instance holds in its public fields', async () => {
  const { unmount } = render(<Inside />);
  await settle();
  expect(text('inside')).toBe('inner!');
  expect(asked).toEqual(['inner']);
  unmount();
});

test('one in a plain private field is not followed, and development says so', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { unmount } = render(<Unfollowed />);
  await settle();
  expect(text('unlinked')).toBe('0 loading');
  expect(warn.mock.calls.map(String).filter((message) => message.includes('`Resource`'))).toHaveLength(1);
  warn.mockRestore();
  unmount();
});

test('one in a plain object that a factory made is followed, and development does not warn', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { unmount } = render(<Parts />);
  await settle();
  expect(text('parts')).toBe('0 part!');
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
  unmount();
});

test('one that a later component reads, when both follow the holder through a plain object', async () => {
  const first = render(<FirstOfStores />);
  await settle();
  expect(asked).toEqual([]);
  const second = render(<SecondOfStores />);
  await settle();
  expect(text('second')).toBe('list!');
  expect(asked).toEqual(['list']);
  second.unmount();
  first.unmount();
});

test('one that a component reads after it was mounted, through a plain object', async () => {
  const { unmount } = render(<LaterOfStores />);
  await settle();
  expect(asked).toEqual([]);
  fireEvent.click(screen.getByTestId('later'));
  await settle();
  expect(text('later')).toBe('0 late!');
  expect(asked).toEqual(['late']);
  unmount();
});

test('one that only a $derived field reads', async () => {
  const { unmount } = render(<StrictMode><Doubled /></StrictMode>);
  expect(text('doubled')).toBe('-2');
  await settle();
  expect(text('doubled')).toBe('16');
  expect(asked).toEqual(['counted']);
  unmount();
});

test('a resource that came as a prop: no warning when the child renders alone', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { unmount } = render(<Passes />);
  await settle();
  expect(text('child')).toBe('0 prop!');
  fireEvent.click(screen.getByTestId('child'));
  await settle();
  expect(text('child')).toBe('1 prop!');
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
  unmount();
});
