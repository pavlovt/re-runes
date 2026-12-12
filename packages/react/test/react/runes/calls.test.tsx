// A component that shows what a call returns updates when the state it read changes.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { totals } from '../sources/calls-store.rune';
import { Count, Local, Own, Total } from '../sources/calls';

const text = (id: string) => screen.getByTestId(id).textContent;

test('a function imported from shared state', () => {
  render(<Total />);
  expect(text('total')).toBe('6');
  act(() => void totals.items.push(4));
  expect(text('total')).toBe('14');
  act(() => void (totals.items[0] = 10));
  expect(text('total')).toBe('32');
  act(() => void totals.items.splice(0, 3, 1, 2));
});

test('a function of the same file that reads shared state', () => {
  render(<Local />);
  const before = totals.items.length;
  expect(text('local')).toBe(String(before));
  act(() => void totals.items.push(5));
  expect(text('local')).toBe(String(before + 1));
  act(() => void totals.items.pop());
});

test('a method of a shared object', () => {
  render(<Count />);
  const before = Number(screen.getByRole('button').textContent!.split(' ')[1]);
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button').textContent).toBe(`count ${before + 1}`);
});

test('a method of what a factory made', () => {
  render(<Own />);
  fireEvent.click(screen.getByRole('button'));
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button').textContent).toBe('own 2');
});
