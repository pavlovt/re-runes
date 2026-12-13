// Assigning a $derived: the value stands until something it is computed from changes.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { expect, test } from 'vitest';
import {
  Choice,
  Instance,
  Likes,
  ModuleDerived,
  PickedParent,
  override,
  product,
  raise,
} from '../sources/writable-derived.rune';

const button = (name: RegExp) => screen.getByRole('button', { name });
const click = (name: RegExp) => fireEvent.click(button(name));
const label = (name: RegExp) => button(name).textContent;

test('in a component, until its state or a prop it uses changes', () => {
  const view = (saved: number) => (
    <StrictMode>
      <Likes saved={saved} />
    </StrictMode>
  );
  const { rerender } = render(view(5));
  click(/likes/);
  expect(label(/likes/)).toBe('likes 100 next 101');
  click(/more/);
  expect(label(/likes/)).toBe('likes 101 next 102');
  // A render for another reason keeps it.
  rerender(view(5));
  expect(label(/likes/)).toBe('likes 101 next 102');
  click(/extra/);
  expect(label(/likes/)).toBe('likes 6 next 7');
  click(/likes/);
  rerender(view(8));
  expect(label(/likes/)).toBe('likes 9 next 10');
});

test('effects see the assigned value', () => {
  const lines: string[] = [];
  const log = (line: string) => void lines.push(line);
  const first = ['a', 'b'];
  const { rerender } = render(<Choice options={first} log={log} />);
  click(/chosen/);
  expect(label(/chosen/)).toBe('chosen b');
  rerender(<Choice options={first} log={log} />);
  expect(label(/chosen/)).toBe('chosen b');
  rerender(<Choice options={['c', 'd']} log={log} />);
  expect(label(/chosen/)).toBe('chosen c');
  expect(lines).toEqual(['a', 'b', 'c']);
});

test('at module level', () => {
  render(<ModuleDerived />);
  click(/module/);
  expect(label(/module/)).toBe('module 3');
  act(() => void override(50));
  expect(label(/module/)).toBe('module 50');
  act(() => void raise());
  expect(label(/module/)).toBe('module 4');
});

test('a field of a class', () => {
  render(<Instance />);
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button').textContent).toBe('sale / 10');
  act(() => product.guess(7));
  expect(screen.getByRole('button').textContent).toBe('sale / 7');
  act(() => void (product.price = 12));
  expect(screen.getByRole('button').textContent).toBe('price 12 / 12');
});

test('assigning a frozen snapshot from render keeps live state', () => {
  render(<PickedParent />);
  expect(screen.getByTestId('picked').textContent).toBe('first');
  click(/pick/);
  expect(screen.getByTestId('picked').textContent).toBe('second');
  click(/edit/);
  expect(screen.getByTestId('picked').textContent).toBe('edited');
  click(/external/);
  expect(screen.getByTestId('picked').textContent).toBe('updated');
});
