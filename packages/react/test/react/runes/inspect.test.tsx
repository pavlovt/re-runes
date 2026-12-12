// $inspect: what it logs, and when.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { Form, Gauge, OneTask, Plain } from '../sources/inspect';
import { add, list, seen, Task, watchList } from '../sources/inspect-store.rune';

// What the module itself logged on import.
const atImport = seen.splice(0);

beforeEach(() => void seen.splice(0));

const taken = () => seen.splice(0);
const click = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));

test('at module level it logs at once, and again right after a write', () => {
  expect(atImport).toEqual([['init', 0]]);
  add();
  expect(taken()).toEqual([['update', 1]]);
});

test('in a component it logs after mount, and when a value or anything inside it changes', () => {
  const { rerender } = render(<Form title="a" />);
  expect(taken()).toEqual([['init', 'a', 0, { tags: [] }]]);
  click(/inc/);
  expect(taken()).toEqual([['update', 'a', 2, { tags: [] }]]);
  click(/tag/);
  expect(taken()).toEqual([['update', 'a', 2, { tags: ['t0'] }]]);
  rerender(<Form title="b" />);
  expect(taken()).toEqual([['update', 'b', 2, { tags: ['t0'] }]]);
  click(/other/);
  expect(taken()).toEqual([]);
});

test('gives copies, not the state', () => {
  render(<Form title="a" />);
  const first = taken()[0]![3];
  click(/tag/);
  expect(first).toEqual({ tags: [] });
});

test('logs "init" both times that StrictMode mounts', () => {
  render(
    <StrictMode>
      <Form title="a" />
    </StrictMode>,
  );
  expect(taken().map(([type]) => type)).toEqual(['init', 'init']);
  click(/inc/);
  expect(taken().map(([type]) => type)).toEqual(['update']);
});

test('writes to the console when given no function', () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  render(<Plain />);
  fireEvent.click(screen.getByRole('button'));
  expect(log.mock.calls).toEqual([
    ['init', 0],
    ['update', 1],
  ]);
  log.mockRestore();
});

test('follows the fields of a class instance, logging each change once', () => {
  render(<OneTask />);
  expect(taken()).toEqual([['init', { done: false, name: 'write' }]]);
  fireEvent.click(screen.getByRole('button'));
  expect(taken()).toEqual([['update', { done: true, name: 'write' }]]);
});

test('follows instances held in state', () => {
  const stop = watchList();
  list.tasks.push(new Task('read'));
  taken();
  act(() => void (list.tasks[0]!.done = true));
  expect(taken()).toEqual([['update', { tasks: [{ done: true, name: 'read' }] }]]);
  stop();
  list.tasks[0]!.done = false;
  expect(taken()).toEqual([]);
});

test('in a factory it lasts as long as the component that made it', () => {
  const { unmount } = render(<Gauge />);
  expect(taken()).toEqual([['init', 'level', 1]]);
  click(/fill/);
  expect(taken()).toEqual([['update', 'level', 2]]);
  unmount();
  expect(taken()).toEqual([]);
});
