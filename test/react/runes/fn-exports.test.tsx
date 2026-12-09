// Reading nested state through what a store module exports: a method, a function, a
// property of a function.
import { act, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { direct, hookCalled, hookProperty, objectInline, objectVariable } from '../sources/fn-exports.rune';
import { Direct, HookCalled, HookProperty, ObjectInline, ObjectVariable } from '../sources/fn-exports';

test.each([
  ['a method, read in one expression', ObjectInline, () => objectInline.get()],
  ['a method, read into a variable', ObjectVariable, () => objectVariable.get()],
  ['the object itself, read into a variable', Direct, () => direct],
  ['a function called', HookCalled, () => hookCalled()],
  ['a method of a function, `hook.getState()`', HookProperty, () => hookProperty.getState()],
] as const)('%s', (_name, Component, store) => {
  render(<Component />);
  expect(screen.getByTestId('x').textContent).toBe('0');
  act(() => {
    store().sessions[0]!.messages.push(1);
  });
  expect(screen.getByTestId('x').textContent).toBe('1');
});
