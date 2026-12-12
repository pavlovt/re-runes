// What only code with runes can express, so only the runes projects run these.
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  CallsAPlainHelper,
  CallsOwnFactory,
  CallsThroughAHelper,
} from '../sources/own-factory.rune';

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => errors.mockRestore());

test.each([
  ['directly', CallsOwnFactory],
  ['through a helper', CallsThroughAHelper],
])('a component cannot call a factory of its own file while rendering: %s', (_, Component) => {
  expect(() => render(<Component />)).toThrow('Use useFactory(createCounter)');
});

test('other helpers of such a file are called as usual', () => {
  render(<CallsAPlainHelper />);
  expect(screen.getByText('n 1')).toBeTruthy();
});
