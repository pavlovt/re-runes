// A resource in a `#private` rune field starts when a component reads it through a getter or a method (M62).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { asked } from '../sources/hidden-resource.rune';
import { Holder, Inside, Later, List, Parts, Unfollowed } from '../sources/hidden-resource';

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
