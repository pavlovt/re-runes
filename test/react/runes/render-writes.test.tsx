// In development, changing state while a component renders throws.
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CallsAWriter, WritesOwnOnRerender } from '../sources/render-writes';

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => errors.mockRestore());

test('a write to shared state while rendering throws', () => {
  expect(() => render(<CallsAWriter />)).toThrow('changed while a component was rendering');
});

test('a component may change its own state while rendering', () => {
  const { rerender } = render(<WritesOwnOnRerender reset={0} />);
  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button').textContent).toBe('count 1');
  rerender(<WritesOwnOnRerender reset={1} />);
  expect(screen.getByRole('button').textContent).toBe('count 0');
});
