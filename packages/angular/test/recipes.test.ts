import { expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { draft, history, redo, undo } from './sources/history';
import { filters, reaction } from './sources/reaction';

const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  TestBed.tick();
};

it('undo and redo: each change is a step, an undo is not, a new change empties redo', async () => {
  await settle();
  expect(history.canUndo).toBe(false);
  draft.title = 'a';
  await settle();
  draft.title = 'ab';
  await settle();
  expect(history.canUndo).toBe(true);
  undo();
  await settle();
  expect(draft.title).toBe('a');
  expect(history.canRedo).toBe(true);
  undo();
  await settle();
  expect(draft.title).toBe('');
  expect(history.canUndo).toBe(false);
  redo();
  await settle();
  expect(draft.title).toBe('a');
  draft.body = 'x';
  await settle();
  expect(history.canRedo).toBe(false);
  undo();
  await settle();
  expect(draft).toEqual({ title: 'a', body: '' });
});

it('undo and redo: several writes in one tick are one step', async () => {
  await settle();
  const before = { ...draft };
  draft.title = 'one';
  draft.body = 'two';
  await settle();
  undo();
  await settle();
  expect(draft).toEqual(before);
});

it('reaction: runs on a change of the expression, not at first, and a write inside does not rerun it', async () => {
  await settle();
  expect(filters.page).toBe(1);
  filters.page = 4;
  await settle();
  expect(filters.page).toBe(4);
  filters.size = 50;
  await settle();
  expect(filters.page).toBe(4);
  filters.query = 'cat';
  await settle();
  expect(filters.page).toBe(1);

  const seen: [string, string][] = [];
  const stop = reaction(() => filters.query, (value, previous) => void seen.push([previous, value]));
  await settle();
  filters.query = 'dog';
  await settle();
  expect(seen).toEqual([['cat', 'dog']]);
  stop();
  filters.query = 'cow';
  await settle();
  expect(seen).toHaveLength(1);
});
