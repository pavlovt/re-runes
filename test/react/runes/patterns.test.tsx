// What only code with runes can express, so only the runes projects run these.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { PageNumber, Pager } from '../sources/pager.rune';
import { increment, reset, todos } from '../sources/patterns-store.rune';
import {
  DerivedFromFunction,
  Draft,
  Facade,
  MemoizedInstance,
  OpenTodos,
  OwnInstance,
  SharedInstance,
  Toggle,
} from '../sources/patterns';
import { ErrorBoundary } from '../helpers';

beforeEach(reset);

const button = (name: RegExp) => screen.getByRole('button', { name });
const click = (name: RegExp) => fireEvent.click(button(name));
const label = (name: RegExp) => button(name).textContent;

test('a getter in an exported $state object', () => {
  render(<OpenTodos />);
  click(/open/);
  click(/open/);
  expect(label(/open/)).toBe('open 2');
  act(() => void (todos.items[0]!.done = true));
  expect(label(/open/)).toBe('open 1');
});

test('an exported object with getters over $state and $derived', () => {
  render(<Facade />);
  act(() => increment());
  expect(screen.getByTestId('facade').textContent).toBe('1 odd');
  act(() => increment());
  expect(screen.getByTestId('facade').textContent).toBe('2 even');
});

test('an instance created by a factory at module level is shared', () => {
  render(
    <>
      <SharedInstance name="a" />
      <SharedInstance name="b" />
    </>,
  );
  const before = Number(label(/^a/)!.split(' ')[1]);
  click(/^a/);
  expect([label(/^a/), label(/^b/)]).toEqual([`a ${before + 10}`, `b ${before + 10}`]);
});

test('useFactory gives each component its own instance, with arguments', () => {
  render(
    <>
      <OwnInstance name="a" step={2} />
      <OwnInstance name="b" step={3} />
    </>,
  );
  click(/^a/);
  click(/^b/);
  click(/^b/);
  expect([label(/^a/), label(/^b/)]).toEqual(['a 2', 'b 6']);
});

test('$derived over a function of a rune file', () => {
  render(<DerivedFromFunction />);
  click(/derived/);
  click(/derived/);
  expect(label(/derived/)).toBe('derived 2');
});

test('a custom hook that returns getters', () => {
  render(<Toggle />);
  click(/light/);
  expect(label(/light/)).toBe('light true');
});

test('local state that starts from shared state', () => {
  act(() => increment());
  render(<Draft />);
  act(() => increment());
  expect(label(/draft/)).toBe('draft 1');
  click(/draft/);
  expect(label(/draft/)).toBe('draft 2');
});

test('assigned state in a rune file with components', () => {
  render(
    <>
      <Pager />
      <PageNumber />
    </>,
  );
  click(/next/);
  click(/next/);
  expect(screen.getByTestId('page').textContent).toBe('3');
});

test('a factory called from useMemo fails and names useFactory', () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const seen: Error[] = [];
  render(
    <ErrorBoundary fallback={<p>failed</p>}>
      <MemoizedInstance />
    </ErrorBoundary>,
    { onCaughtError: (error) => seen.push(error as Error) },
  );
  expect(seen[0]!.message).toContain('Use useFactory(createCounter)');
  errors.mockRestore();
});
