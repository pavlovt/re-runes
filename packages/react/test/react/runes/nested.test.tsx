// Shared state reached through an exported array, or a getter deeper down.
import { act, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { bump, toggle } from '../sources/nested-store.rune';
import { Lists, Theme } from '../sources/nested';

const text = (id: string) => screen.getByTestId(id).textContent;

test('an exported array of state objects', () => {
  render(<Lists />);
  expect(text('lists')).toBe('1,2');
  act(bump);
  expect(text('lists')).toBe('2,2');
});

test('a getter two objects deep', () => {
  render(<Theme />);
  expect(text('theme')).toBe('site light');
  act(toggle);
  expect(text('theme')).toBe('site dark');
});
