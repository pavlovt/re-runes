// The recipes in docs/recipes.md: undo and redo, and a reaction.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Editor } from '../sources/recipes-editor';
import { draft, history, redo, undo } from '../sources/recipes-history.rune';
import { filters, reaction, stop } from '../sources/recipes-reaction.rune';

test('the docs show the code that is tested', () => {
  const page = readFileSync('../../docs/recipes.md', 'utf8').replaceAll('\r\n', '\n');
  for (const file of ['recipes-history.rune.ts', 'recipes-reaction.rune.ts', 'recipes-editor.tsx']) {
    const source = readFileSync(`test/react/sources/${file}`, 'utf8').replaceAll('\r\n', '\n').trim();
    // The docs name the files by what they do.
    expect(page, file).toContain(source.replace("'./recipes-history.rune'", "'./history.rune'"));
  }
});

test('undo and redo step through the changes and the buttons follow', () => {
  render(<Editor />);
  const undoButton = screen.getByText('Undo') as HTMLButtonElement;
  const redoButton = screen.getByText('Redo') as HTMLButtonElement;
  const title = screen.getByLabelText('title') as HTMLInputElement;
  expect(undoButton.disabled).toBe(true);
  expect(redoButton.disabled).toBe(true);

  fireEvent.change(title, { target: { value: 'a' } });
  fireEvent.change(title, { target: { value: 'ab' } });
  fireEvent.change(screen.getByLabelText('body'), { target: { value: 'text' } });
  expect(draft).toEqual({ title: 'ab', body: 'text' });
  expect(undoButton.disabled).toBe(false);

  fireEvent.click(undoButton);
  expect(title.value).toBe('ab');
  expect((screen.getByLabelText('body') as HTMLTextAreaElement).value).toBe('');
  expect(redoButton.disabled).toBe(false);

  fireEvent.click(undoButton);
  fireEvent.click(undoButton);
  expect(title.value).toBe('');
  expect(undoButton.disabled).toBe(true);

  fireEvent.click(redoButton);
  expect(title.value).toBe('a');

  // A new change drops what was undone.
  fireEvent.change(title, { target: { value: 'x' } });
  expect(redoButton.disabled).toBe(true);
  act(() => undo());
  expect(draft.title).toBe('a');
  act(() => redo());
  expect(draft.title).toBe('x');
  expect(history).toEqual({ canUndo: true, canRedo: false });
});

test('a reaction runs for a change of what it reads, not for the first read or for an equal value', () => {
  expect(filters.page).toBe(1);
  filters.page = 4;
  filters.size = 50;
  expect(filters.page).toBe(4);
  filters.query = 'a';
  expect(filters.page).toBe(1);

  const seen: [string, string][] = [];
  const stopMine = reaction(
    () => filters.query.length > 0,
    (value, previous) => void seen.push([String(previous), String(value)]),
  );
  filters.query = 'ab';
  expect(seen).toEqual([]);
  filters.query = '';
  expect(seen).toEqual([['true', 'false']]);
  stopMine();
  filters.query = 'c';
  expect(seen).toHaveLength(1);

  stop();
  filters.page = 3;
  filters.query = 'd';
  expect(filters.page).toBe(3);
});
