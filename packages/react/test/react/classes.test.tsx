// Instances of classes with rune fields in components.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
  CreatesInRender,
  Local,
  OwnList,
  SharedList,
  addOutside,
  reset,
  snapshotOfList,
} from './fixtures/classes';
import { renders } from './helpers';

beforeEach(() => {
  act(() => reset());
  for (const key of Object.keys(renders)) delete renders[key];
});

const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const labels = () => screen.getAllByRole('listitem').map((item) => item.firstChild!.textContent);
const remaining = () => screen.getByTestId('remaining').textContent;

describe('a shared instance', () => {
  test('updates what shows the changed field, and only that row', () => {
    render(<SharedList />);
    expect([labels(), remaining()]).toEqual([['a-', 'b-'], '2']);
    click('a-');
    expect([labels(), remaining()]).toEqual([['a+', 'b-'], '1']);
    expect(screen.getByTestId('toggles-a').textContent).toBe('1');
    expect(renders).toEqual({ a: 2, b: 1 });
  });

  test('can be added to from a handler', () => {
    render(<SharedList />);
    click('add');
    expect([labels(), remaining()]).toEqual([['a-', 'b-', 'c-'], '3']);
    expect(renders).toEqual({ a: 1, b: 1, c: 1 });
  });

  test('can be changed outside React', () => {
    render(<SharedList />);
    act(() => addOutside('d'));
    expect(labels()).toEqual(['a-', 'b-', 'd-']);
  });

  test('has a plain copy', () => {
    expect(snapshotOfList()).toEqual({
      items: [
        { done: false, text: 'a', label: 'a-' },
        { done: false, text: 'b', label: 'b-' },
      ],
    });
  });
});

test('useFactory gives each component its own instance', () => {
  render(
    <>
      <Local name="p" />
      <Local name="q" />
    </>,
  );
  click('p- 0');
  expect(button('p+ 1')).toBeTruthy();
  expect(button('q- 0')).toBeTruthy();
});

test('instances in the state of a component', () => {
  render(<OwnList />);
  click('x-');
  expect(labels()).toEqual(['x+', 'y-']);
  click('more');
  expect(labels()).toEqual(['x+', 'y-', 'z-']);
  expect(renders).toEqual({ x: 2, y: 1, z: 1 });
  click('clear');
  expect(labels()).toEqual(['y-', 'z-']);
  click('y-');
  expect(labels()).toEqual(['y+', 'z-']);
});

test('creating an instance while rendering is refused', () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => render(<CreatesInRender />)).toThrow('Use useFactory(() => new Todo())');
  errors.mockRestore();
});
