// State tied to a history entry, in components, with and without React Compiler.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';

// A stand-in for the Navigation API, which jsdom does not have. It is there before
// the component's module is loaded.
const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const api = {
    currentEntry: { key: 'entry-1' },
    addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
  };
  (globalThis as { navigation?: unknown }).navigation = api;
  return {
    go(key: string) {
      api.currentEntry = { key };
      for (const fn of [...listeners]) fn();
      return Promise.resolve();
    },
  };
});

import { Note } from '../sources/entry';

const input = () => screen.getByTestId('note') as HTMLInputElement;
const tick = () => act(() => new Promise<void>((resolve) => queueMicrotask(resolve)));

beforeEach(async () => {
  window.sessionStorage.clear();
  await act(() => nav.go('entry-1'));
});

test('a component remounted on the same entry, as after Back or a reload, has its value', async () => {
  const first = render(<Note />);
  fireEvent.change(input(), { target: { value: 'half a sentence' } });
  expect(input().value).toBe('half a sentence');
  await tick();
  first.unmount();

  render(<Note />);
  expect(input().value).toBe('half a sentence');
});

test('a component that stays shows the value of the entry it is on', async () => {
  render(<Note />);
  fireEvent.change(input(), { target: { value: 'one' } });
  await tick();

  await act(() => nav.go('entry-2'));
  expect(input().value).toBe('');
  fireEvent.change(input(), { target: { value: 'two' } });
  await tick();

  await act(() => nav.go('entry-1'));
  expect(input().value).toBe('one');
  await act(() => nav.go('entry-2'));
  expect(input().value).toBe('two');
});
