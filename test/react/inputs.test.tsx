// A controlled input must be re-rendered inside the input event; otherwise React
// puts the old value back and the caret jumps to the end (Valtio's batching bug).
import { act, render, screen } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { Inputs } from './fixtures/inputs';
import { reset } from './fixtures/store';

beforeEach(reset);

const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;

test.each(['primitive', 'object', 'module'])('typing in the middle keeps the caret: %s', (label) => {
  render(<Inputs />);
  const input = screen.getByLabelText<HTMLInputElement>(label);
  expect(input.value).toBe('abc');

  act(() => {
    setValue.call(input, 'abXc');
    input.setSelectionRange(3, 3);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  expect(input.value).toBe('abXc');
  expect(input.selectionStart).toBe(3);
});
