// What only code with runes can express, so only the runes projects run these.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { Clocked, CreatesOwnClass, createTimer } from '../sources/class-patterns.rune';

test('a component cannot create an instance of a class of its own file while rendering', () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => render(<CreatesOwnClass />)).toThrow('Use useFactory(() => new Own())');
  errors.mockRestore();
});

test('an effect in a constructor belongs to the component that made the instance', () => {
  const lines: string[] = [];
  const { unmount } = render(<Clocked log={(line) => void lines.push(line)} />);
  expect(lines).toEqual(['tick 0']);
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button').textContent).toBe('ticks 1');
  expect(lines).toEqual(['tick 0', 'stop', 'tick 1']);
  unmount();
  expect(lines).toEqual(['tick 0', 'stop', 'tick 1', 'stop']);
});

test('and needs an owner otherwise', () => {
  expect(() => createTimer(() => {})).toThrow('needs an owner');
});
