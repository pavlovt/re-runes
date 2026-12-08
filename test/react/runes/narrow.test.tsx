// A component renders again for the keys of shared state it reads, not for others.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Profiler, type ReactNode } from 'react';
import { beforeEach, expect, test } from 'vitest';
import { app, board, list, reset } from '../sources/narrow-store.rune';
import {
  AddItem,
  BoardCardCount,
  BoardCount,
  BoardTitle,
  Computed,
  Count,
  Destructured,
  ListLength,
  Rename,
  Theme,
  UserName,
  Whole,
} from '../sources/narrow';

beforeEach(reset);

let commits: Record<string, number>;

/** Each child in a Profiler, counting the commits of each. */
function counted(children: Record<string, ReactNode>) {
  commits = Object.fromEntries(Object.keys(children).map((id) => [id, 0]));
  render(
    <>
      {Object.entries(children).map(([id, child]) => (
        <Profiler key={id} id={id} onRender={() => void commits[id]!++}>
          {child}
        </Profiler>
      ))}
    </>,
  );
  const start = { ...commits };
  /** Which of them rendered since the last call. */
  return () => {
    const rendered = Object.keys(commits).filter((id) => commits[id] !== start[id]);
    Object.assign(start, commits);
    return rendered.sort();
  };
}

const text = (id: string) => screen.getByTestId(id).textContent;

test('an object: only the components that read the changed key', () => {
  const rendered = counted({
    user: <UserName />,
    theme: <Theme />,
    add: <AddItem />,
    destructured: <Destructured />,
    whole: <Whole />,
    computed: <Computed name="theme" />,
    count: <Count />,
    rename: <Rename />,
  });

  fireEvent.click(screen.getByRole('button', { name: /add in/ }));
  expect(rendered()).toEqual(['computed', 'count', 'whole']);
  expect(text('count')).toBe('1');

  act(() => void (app.theme = 'dark'));
  expect(rendered()).toEqual(['add', 'computed', 'count', 'destructured', 'rename', 'theme', 'whole']);
  expect(text('theme')).toBe('dark');
  expect(text('destructured')).toBe('dark');

  // Inside what a key holds.
  act(() => void (app.user!.name = 'grace'));
  expect(rendered()).toEqual(['computed', 'count', 'user', 'whole']);
  expect(text('user')).toBe('grace');

  // The key itself, through a method.
  fireEvent.click(screen.getByRole('button', { name: /rename/ }));
  expect(text('user')).toBe('grace');
  act(() => void (app.user = null));
  expect(text('user')).toBe('nobody');
  act(() => void (app.user = { name: 'lin' }));
  expect(text('user')).toBe('lin');
  rendered();
  act(() => void (app.user!.name = 'max'));
  expect(rendered()).toEqual(['computed', 'count', 'user', 'whole']);
  expect(text('user')).toBe('max');
});

test('a class instance: only the components that read the changed field', () => {
  const rendered = counted({
    title: <BoardTitle />,
    count: <BoardCount />,
    cards: <BoardCardCount />,
  });
  fireEvent.click(screen.getByRole('button', { name: 'board' }));
  expect(rendered()).toEqual(['cards', 'count']);
  expect(text('board-count')).toBe('1');
  expect(text('board-cards')).toBe('1');

  act(() => void (board.title = 'plan'));
  expect(rendered()).toEqual(['cards', 'count', 'title']);
  expect(screen.getByRole('button', { name: 'plan' })).toBeTruthy();
});

test('an array is followed whole', () => {
  render(<ListLength />);
  act(() => void list.push('b'));
  expect(text('list')).toBe('2');
  act(() => void (list[0] = 'z'));
  expect(text('list')).toBe('2');
});
