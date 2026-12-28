// Components that show reactive built-ins, with and without React Compiler.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  Careless,
  Day,
  InState,
  Local,
  Owned,
  Page,
  Scores,
  Shared,
  Tasks,
  Watcher,
} from '../sources/reactivity';
import { reset, selected, tasks } from '../sources/reactivity-store.rune';
import { ErrorBoundary } from '../helpers';

beforeEach(reset);
afterEach(() => vi.restoreAllMocks());

const button = (name: RegExp) => screen.getByRole('button', { name });
const click = (name: RegExp) => fireEvent.click(button(name));
const label = (name: RegExp) => button(name).textContent;

test('a shared ReactiveSet', () => {
  render(
    <>
      <Shared id="a" />
      <Shared id="b" />
    </>,
  );
  click(/^a /);
  expect(label(/^a /)).toBe('a on of 1');
  expect(label(/^b /)).toBe('b off of 1');
  act(() => void selected.add('b'));
  expect(label(/^b /)).toBe('b on of 2');
  click(/^a /);
  expect(label(/^a /)).toBe('a off of 1');
});

test('instances held in a shared ReactiveMap, in memoized rows', () => {
  render(<Tasks />);
  click(/add/);
  click(/add/);
  expect(label(/^t1 /)).toBe('t1 open');
  click(/^t0 /);
  expect(label(/^t0 /)).toBe('t0 done');
  expect(screen.getByTestId('first').textContent).toBe('first done');
  click(/^t0 /);
  expect(label(/^t0 /)).toBe('t0 open');
  act(() => void tasks.delete('t0'));
  expect(screen.queryByRole('button', { name: /^t0 / })).toBeNull();
});

test('$state holding a ReactiveSet, and a $derived over it', () => {
  render(<Local />);
  click(/local/);
  click(/local/);
  expect(label(/local/)).toBe('local 2');
});

test('a ReactiveMap of a component, given to a child as a prop', () => {
  render(<Owned />);
  click(/name/);
  click(/name/);
  expect(screen.getByTestId('names').textContent).toBe('n0,n1');
});

// The keys of a map are state too, as its values and the items of a set are.
test('a change inside an object key of a shared ReactiveMap', () => {
  render(<Scores />);
  expect(label(/rename/)).toBe('rename a a a');
  click(/rename/);
  expect(label(/rename/)).toBe('rename b b b');
});

test('a ReactiveSet inside shared $state', () => {
  render(<InState />);
  click(/ids/);
  click(/ids/);
  expect(label(/ids/)).toBe('ids 2');
});

test('a ReactiveDate', () => {
  render(<Day />);
  click(/day/);
  click(/day/);
  expect(label(/day/)).toBe('day 3');
});

test('a ReactiveURL and its parameters', () => {
  render(<Page />);
  click(/page/);
  click(/page/);
  expect(label(/page/)).toBe('page 3 at ?page=3');
});

test('an effect hears of the key that it reads', () => {
  const lines: string[] = [];
  render(<Watcher log={(line) => lines.push(line)} />);
  act(() => void selected.add('b'));
  act(() => void selected.add('a'));
  expect(lines).toEqual(['a false', 'a true']);
});

test('making one while rendering is refused', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const seen: string[] = [];
  render(
    <ErrorBoundary fallback={<p>failed</p>}>
      <Careless />
    </ErrorBoundary>,
    { onCaughtError: (error) => void seen.push((error as Error).message) },
  );
  expect(seen[0]).toContain('new ReactiveSet() creates state');
});
